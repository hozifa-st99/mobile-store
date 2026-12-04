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
  const { role } = useScreenAccess();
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
          هذه الشاشة متاحة لمدير النظام فقط.
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="تصدير نسخة احتياطية" subtitle="تنزيل نسخة من بيانات النظام" />

      <div className="mb-4">
        <Link
          href="/dashboard/settings"
          className="text-sm text-primary-light hover:text-white transition-colors"
        >
          ← العودة للإعدادات
        </Link>
      </div>

      <section className="glass-card p-6 border border-primary/25 bg-primary/5 max-w-2xl">
        <p className="text-sm text-muted mb-5">
          يُحفظ الملف على جهازك. يُفضّل أخذ نسخة بشكل دوري.
        </p>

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