import { NextRequest, NextResponse } from "next/server";

import { requireCompanyAdmin } from "@/lib/api-auth";
import {
  buildAdminBackupFileName,
  createValidatedBackupWebReadable,
  spawnDatabaseBackupStream,
} from "@/lib/database-backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

export async function GET(request: NextRequest) {
  const { error } = await requireCompanyAdmin(request);
  if (error) return error;

  const fileName = buildAdminBackupFileName();

  try {
    const backup = await spawnDatabaseBackupStream("without_user_accounts");
    const body = createValidatedBackupWebReadable(backup);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
        "Transfer-Encoding": "chunked",
        "X-Backup-Scope": "without_user_accounts",
      },
    });
  } catch (err) {
    console.error("admin database backup download:", err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "تعذر إنشاء النسخة الاحتياطية" },
      { status: 500 }
    );
  }
}