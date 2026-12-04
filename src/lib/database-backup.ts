import "server-only";

import { spawn, type ChildProcess } from "child_process";
import { existsSync } from "fs";
import { Readable, Transform } from "stream";
import { join } from "path";

import {
  ADMIN_BACKUP_FILE_PREFIX,
  BACKUP_EXCLUDED_USER_TABLE,
  BACKUP_FILE_EXTENSION,
  BACKUP_FILE_PREFIX,
} from "@/lib/database-backup-constants";

export type DatabaseBackupScope = "full" | "without_user_accounts";

const PG_BINARIES = ["pg_dump", "pg_restore"] as const;
type PgBinary = (typeof PG_BINARIES)[number];

export interface PgConnectionConfig {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
  sslmode?: string;
}

export function getDatabaseConnectionUrl(): string {
  const url = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error("رابط قاعدة البيانات غير مُعرّف على السيرفر");
  }
  return url;
}

export function getPgConnectionConfig(): PgConnectionConfig {
  const raw = getDatabaseConnectionUrl();
  const parsed = new URL(raw);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, "") || "").split("?")[0];
  if (!database) {
    throw new Error("اسم قاعدة البيانات غير موجود في رابط الاتصال");
  }

  const sslmode =
    parsed.searchParams.get("sslmode")?.trim() ||
    parsed.searchParams.get("ssl")?.trim() ||
    undefined;

  return {
    host: parsed.hostname,
    port: parsed.port || "5432",
    user: decodeURIComponent(parsed.username || "postgres"),
    password: decodeURIComponent(parsed.password || ""),
    database,
    sslmode,
  };
}

export function buildPgProcessEnv(config: PgConnectionConfig): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  env.PGPASSWORD = config.password;

  if (config.sslmode) {
    env.PGSSLMODE = config.sslmode;
  } else if (config.host !== "localhost" && config.host !== "127.0.0.1") {
    env.PGSSLMODE = env.PGSSLMODE || "require";
  }

  return env;
}

function pgDumpBaseArgs(config: PgConnectionConfig): string[] {
  return [
    "--format=custom",
    "--no-owner",
    "--no-acl",
    "-h",
    config.host,
    "-p",
    config.port,
    "-U",
    config.user,
    "-d",
    config.database,
  ];
}

function pgDumpScopeArgs(scope: DatabaseBackupScope): string[] {
  if (scope === "full") return [];
  return ["--exclude-table-data", BACKUP_EXCLUDED_USER_TABLE];
}

function pgRestoreBaseArgs(config: PgConnectionConfig): string[] {
  return [
    "--clean",
    "--if-exists",
    "--no-owner",
    "--no-acl",
    "--single-transaction",
    "-h",
    config.host,
    "-p",
    config.port,
    "-U",
    config.user,
    "-d",
    config.database,
  ];
}

export function buildBackupFileName(date = new Date()): string {
  const stamp = date.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${BACKUP_FILE_PREFIX}${stamp}${BACKUP_FILE_EXTENSION}`;
}

export function buildAdminBackupFileName(date = new Date()): string {
  const stamp = date.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${ADMIN_BACKUP_FILE_PREFIX}${stamp}${BACKUP_FILE_EXTENSION}`;
}

export function isPgCustomBackupBuffer(buffer: Buffer | Uint8Array): boolean {
  return buffer.length >= 5 && Buffer.from(buffer.subarray(0, 5)).toString("utf8") === "PGDMP";
}

export function sanitizeBackupUploadFileName(name: string): string {
  const base = name.replace(/[^a-zA-Z0-9._\u0600-\u06FF-]/g, "_");
  const lower = base.toLowerCase();
  if (lower.endsWith(BACKUP_FILE_EXTENSION)) return base;
  return `${base}${BACKUP_FILE_EXTENSION}`;
}

function resolvePgBinary(name: PgBinary): string {
  const fileName = process.platform === "win32" ? `${name}.exe` : name;

  const explicit =
    name === "pg_dump"
      ? process.env.PG_DUMP_PATH?.trim()
      : process.env.PG_RESTORE_PATH?.trim();
  if (explicit && existsSync(explicit)) return explicit;

  const binDir = process.env.PG_BIN_DIR?.trim();
  if (binDir) {
    const fromDir = join(binDir, fileName);
    if (existsSync(fromDir)) return fromDir;
  }

  if (process.platform === "win32") {
    for (const version of ["17", "16", "15", "14", "13", "12"]) {
      const candidate = join("C:\\Program Files\\PostgreSQL", version, "bin", fileName);
      if (existsSync(candidate)) return candidate;
    }
  }

  return fileName;
}

function verifyPgBinaryRuns(command: string, label: PgBinary): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, ["--version"], {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(
        new Error(
          `تعذر تشغيل ${label}. ثبّت PostgreSQL client tools أو عيّن PG_BIN_DIR / PG_DUMP_PATH على السيرفر. (${error.message})`
        )
      );
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          stderr.trim() ||
            `أدوات PostgreSQL (${label}) غير متوفرة على السيرفر. ثبّت client tools ثم أعد المحاولة.`
        )
      );
    });
  });
}

async function assertPgBinaryAvailable(name: PgBinary): Promise<string> {
  const binary = resolvePgBinary(name);
  if (binary.includes("/") || binary.includes("\\")) {
    if (!existsSync(binary)) {
      throw new Error(`مسار ${name} غير موجود: ${binary}`);
    }
    return binary;
  }
  await verifyPgBinaryRuns(binary, name);
  return binary;
}

function runPgCommand(
  name: PgBinary,
  args: string[],
  env: NodeJS.ProcessEnv
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const command = resolvePgBinary(name);
    const child = spawn(command, args, {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(
        new Error(
          `تعذر تشغيل ${name}. تأكد من تثبيت PostgreSQL client tools على السيرفر. (${error.message})`
        )
      );
    });

    child.on("close", (code) => {
      resolve({ stdout, stderr, code: code ?? -1 });
    });
  });
}

function assertPgRestoreSucceeded(stderr: string, code: number): void {
  if (code === 0) return;

  const detail = stderr.trim();
  if (/(\bERROR:|\bFATAL:)/i.test(detail)) {
    throw new Error(detail || `فشل pg_restore (رمز ${code})`);
  }

  if (code !== 0) {
    throw new Error(detail || `فشل pg_restore (رمز ${code})`);
  }
}

export async function createDatabaseBackup(
  outputPath: string,
  scope: DatabaseBackupScope = "full"
): Promise<void> {
  await assertPgBinaryAvailable("pg_dump");
  const config = getPgConnectionConfig();
  const env = buildPgProcessEnv(config);

  const { stderr, code } = await runPgCommand(
    "pg_dump",
    [...pgDumpBaseArgs(config), ...pgDumpScopeArgs(scope), "--file", outputPath],
    env
  );

  if (code !== 0) {
    throw new Error(stderr.trim() || `فشل pg_dump (رمز ${code})`);
  }
}

export type DatabaseBackupStream = {
  stdout: NodeJS.ReadableStream;
  done: Promise<void>;
  abort: () => void;
};

export async function spawnDatabaseBackupStream(
  scope: DatabaseBackupScope = "full"
): Promise<DatabaseBackupStream> {
  await assertPgBinaryAvailable("pg_dump");
  const config = getPgConnectionConfig();
  const env = buildPgProcessEnv(config);
  const command = resolvePgBinary("pg_dump");

  const args = [...pgDumpBaseArgs(config), ...pgDumpScopeArgs(scope), "--file", "-"];

  const child: ChildProcess = spawn(command, args, {
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });

  if (!child.stdout) {
    throw new Error("تعذر قراءة مخرجات pg_dump");
  }

  const done = new Promise<void>((resolve, reject) => {
    child.on("error", (error) => {
      reject(
        new Error(
          `تعذر تشغيل pg_dump. تأكد من PostgreSQL client tools على السيرفر. (${error.message})`
        )
      );
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(stderr.trim() || `فشل pg_dump (رمز ${code ?? "?"})`));
    });
  });

  return {
    stdout: child.stdout,
    done,
    abort: () => {
      child.kill("SIGTERM");
    },
  };
}

export async function restoreDatabaseBackup(inputPath: string): Promise<void> {
  await assertPgBinaryAvailable("pg_restore");
  const config = getPgConnectionConfig();
  const env = buildPgProcessEnv(config);

  const { stderr, code } = await runPgCommand(
    "pg_restore",
    [...pgRestoreBaseArgs(config), inputPath],
    env
  );

  assertPgRestoreSucceeded(stderr, code);
}

export async function savePreRestoreSafetyBackup(outputPath: string): Promise<void> {
  await createDatabaseBackup(outputPath);
  const { stat } = await import("fs/promises");
  const info = await stat(outputPath);
  if (info.size <= 0) {
    throw new Error("فشل إنشاء نسخة أمان قبل الاستعادة — الملف فارغ");
  }
}

/** بث التنزيل مع التحقق من ترويسة PGDMP دون تحميل الملف كاملاً في الذاكرة */
export function createValidatedBackupWebReadable(
  backup: DatabaseBackupStream
): ReadableStream<Uint8Array> {
  let headerChecked = false;
  let prefix = Buffer.alloc(0);

  const transform = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      if (!headerChecked) {
        prefix = Buffer.concat([prefix, chunk]);
        if (prefix.length < 5) {
          callback();
          return;
        }
        if (!isPgCustomBackupBuffer(prefix)) {
          backup.abort();
          callback(new Error("ملف النسخة الاحتياطية غير صالح"));
          return;
        }
        headerChecked = true;
        callback(null, prefix);
        prefix = Buffer.alloc(0);
        return;
      }
      callback(null, chunk);
    },
    flush(callback) {
      if (!headerChecked) {
        backup.abort();
        callback(new Error("فشل إنشاء النسخة الاحتياطية — الملف فارغ"));
        return;
      }
      backup.done.then(() => callback()).catch((err) => callback(err));
    },
  });

  backup.stdout.pipe(transform);
  backup.stdout.on("error", (err) => {
    transform.destroy(err);
    backup.abort();
  });
  transform.on("error", () => backup.abort());

  return Readable.toWeb(transform) as ReadableStream<Uint8Array>;
}