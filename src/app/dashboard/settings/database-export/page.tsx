"use client";

import { useState } from "react";
import Link from "next/link";

import PageHeader from "@/components/layout/PageHeader";
import { toast } from "@/lib/toast";
import { isAdminRole, isSuperAdminRole } from "@/lib/permissions";
import { useScreenAccess } from "@/hooks/use-screen-access";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} بايت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ك.ب`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} م.ب`;
}

export default function DatabaseExportSettingsPage() {
  const { role, isSuperAdmin } = useScreenAccess();
  const allowed = isAdminRole(role) || isSuperAdminRole(role);
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const response = await fetch("/api/settings/database-backup/admin", {
        method: "GET",
        credentials: "include",
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "تعذر إنشاء النسخة الاحتياطية");
      }

      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/i);
      const fileName = match?.[1] || `mobile-store-backup-no-users-${Date.now()}.dump`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      toast.success(`تم تنزيل النسخة (${formatBytes(blob.size)})`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تنزيل النسخة الاحتياطية");
    } finally {
      setDownloading(false);
    }
  };

  if (!allowed) {
    return (
      <>
        <PageHeader title="تصدير نسخة احتياطية" subtitle="لمدير النظام" />
        <div className="glass-card p-8 text-center text-muted">
          هذه الشاشة متاحة لمدير النظام أو السوبر أدمن.
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="تصدير نسخة احتياطية (مدير النظام)"
        subtitle="نسخة بدون جدول الحسابات — مخصّصة لمدير النظام؛ السوبر أدمن يمكنه استخدامها أيضاً"
      />

      <div className="mb-4">
        <Link
          href="/dashboard/settings"
          className="text-sm text-primary-light hover:text-white transition-colors"
        >
          ← العودة للإعدادات
        </Link>
      </div>

      {isSuperAdmin ? (
        <p className="text-xs text-muted mb-4 max-w-2xl">
          أنت مسجّل كسوبر أدمن — يمكنك تنزيل هذه النسخة (كما يفعل مدير النظام). النسخة الكاملة مع
          الاستعادة من شاشة «النسخ الاحتياطي» المنفصلة.
        </p>
      ) : null}

      <section className="glass-card p-6 border border-primary/25 bg-primary/5 max-w-2xl">
        <span className="inline-block text-[11px] font-bold uppercase tracking-wide text-primary-light/90 mb-2">
          خاص بمدير النظام
        </span>
        <h2 className="text-lg font-bold text-white mb-2">تنزيل نسخة بدون حسابات المستخدمين</h2>
        <p className="text-sm text-muted mb-4">
          تشمل كل بيانات قاعدة البيانات ما عدا <strong className="text-white">جدول users</strong> (الحسابات
          وكلمات السر). مناسبة للأرشفة والمراجعة —{" "}
          <strong className="text-white">لا تُستخدم للاستعادة الكاملة</strong> على السيرفر.
        </p>

        <ul className="text-sm text-muted space-y-2 mb-5 list-disc list-inside">
          <li>لا يشمل السوبر أدمن ولا أي حساب موظف</li>
          <li>ملفات الشعار على التخزين السحابي لا تدخل النسخة</li>
          <li>لا يوجد استعادة من هذه الشاشة — تنزيل فقط</li>
        </ul>

        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="w-full sm:w-auto px-8 h-12 rounded-xl font-bold bg-primary/25 text-primary-light border border-primary/40 hover:bg-primary/35 transition-colors disabled:opacity-50"
        >
          {downloading ? "جاري إنشاء النسخة..." : "تنزيل النسخة الاحتياطية"}
        </button>
      </section>
    </>
  );
}