import { createWriteStream } from "fs";
import { copyFile, mkdtemp, open, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import type { ReadableStream as NodeReadableStream } from "stream/web";

import { NextRequest, NextResponse } from "next/server";

import { requireSuperAdmin } from "@/lib/api-auth";
import {
  BACKUP_FILE_EXTENSION,
  MAX_RESTORE_BYTES,
  RESTORE_CONFIRMATION_TEXT,
} from "@/lib/database-backup-constants";
import {
  buildBackupFileName,
  createValidatedBackupWebReadable,
  isPgCustomBackupBuffer,
  restoreDatabaseBackup,
  sanitizeBackupUploadFileName,
  savePreRestoreSafetyBackup,
  spawnDatabaseBackupStream,
} from "@/lib/database-backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

async function readBackupFileHeader(filePath: string): Promise<Buffer> {
  const handle = await open(filePath, "r");
  try {
    const header = Buffer.alloc(5);
    const { bytesRead } = await handle.read(header, 0, 5, 0);
    return header.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export async function GET(request: NextRequest) {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const fileName = buildBackupFileName();

  try {
    const backup = await spawnDatabaseBackupStream();
    const body = createValidatedBackupWebReadable(backup);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
        "Transfer-Encoding": "chunked",
      },
    });
  } catch (err) {
    console.error("database backup download:", err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "تعذر إنشاء النسخة الاحتياطية" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  let tempDir = "";
  let preRestoreStoredPath: string | null = null;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const confirmation = String(formData.get("confirmation") ?? "").trim();

    if (confirmation !== RESTORE_CONFIRMATION_TEXT) {
      return NextResponse.json(
        { message: `اكتب "${RESTORE_CONFIRMATION_TEXT}" للتأكيد قبل الاستعادة` },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ message: "يجب اختيار ملف النسخة الاحتياطية" }, { status: 400 });
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(BACKUP_FILE_EXTENSION)) {
      return NextResponse.json(
        { message: `الملف يجب أن يكون بصيغة ${BACKUP_FILE_EXTENSION}` },
        { status: 400 }
      );
    }

    if (file.size <= 0) {
      return NextResponse.json({ message: "الملف فارغ" }, { status: 400 });
    }

    if (file.size > MAX_RESTORE_BYTES) {
      return NextResponse.json(
        {
          message: `حجم الملف أكبر من الحد المسموح (${Math.round(MAX_RESTORE_BYTES / (1024 * 1024))} ميجابايت)`,
        },
        { status: 400 }
      );
    }

    tempDir = await mkdtemp(join(tmpdir(), "mobile-store-restore-"));

    const safetyFileName = `pre-restore-${buildBackupFileName()}`;
    const safetyBackupPath = join(tempDir, safetyFileName);
    await savePreRestoreSafetyBackup(safetyBackupPath);

    const preRestoreDir = process.env.BACKUP_PRE_RESTORE_DIR?.trim();
    if (preRestoreDir) {
      const { mkdir } = await import("fs/promises");
      await mkdir(preRestoreDir, { recursive: true });
      preRestoreStoredPath = join(preRestoreDir, safetyFileName);
      await copyFile(safetyBackupPath, preRestoreStoredPath);
    }

    const safeName = sanitizeBackupUploadFileName(file.name);
    const restorePath = join(tempDir, safeName);

    const webStream = file.stream();
    await pipeline(
      Readable.fromWeb(webStream as unknown as NodeReadableStream),
      createWriteStream(restorePath)
    );

    const header = await readBackupFileHeader(restorePath);
    if (!isPgCustomBackupBuffer(header)) {
      return NextResponse.json(
        { message: "ملف النسخة الاحتياطية غير صالح — استخدم ملفاً تم تنزيله من هذه الشاشة" },
        { status: 400 }
      );
    }

    await restoreDatabaseBackup(restorePath);

    const { stat } = await import("fs/promises");
    const restoredInfo = await stat(restorePath);

    return NextResponse.json({
      message: "تمت استعادة قاعدة البيانات بنجاح. يُفضّل إعادة تحميل الصفحة.",
      restoredBytes: restoredInfo.size,
      preRestoreSafetyBackup: preRestoreStoredPath,
    });
  } catch (err) {
    console.error("database backup restore:", err);
    const message = err instanceof Error ? err.message : "تعذرت استعادة النسخة الاحتياطية";
    const body: { message: string; preRestoreSafetyBackup?: string | null } = { message };
    if (preRestoreStoredPath) {
      body.preRestoreSafetyBackup = preRestoreStoredPath;
      body.message = `${message} — وُجدت نسخة أمان للبيانات قبل محاولة الاستعادة على السيرفر.`;
    }
    return NextResponse.json(body, { status: 500 });
  } finally {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}