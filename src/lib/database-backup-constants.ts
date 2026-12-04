export const BACKUP_FILE_EXTENSION = ".dump";
export const BACKUP_FILE_PREFIX = "mobile-store-backup-";
/** نسخة مدير النظام — بدون بيانات جدول users */
export const ADMIN_BACKUP_FILE_PREFIX = "mobile-store-backup-no-users-";
export const RESTORE_CONFIRMATION_TEXT = "استعادة";

/** جدول الحسابات في PostgreSQL (Prisma @@map("users")) */
export const BACKUP_EXCLUDED_USER_TABLE = "public.users";

/** حد رفع ملف الاستعادة (1 جيجابايت) */
export const MAX_RESTORE_BYTES = 1024 * 1024 * 1024;