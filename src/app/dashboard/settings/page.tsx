"use client";

import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import { em } from "@/components/ui/TableEmoji";
import { isAdminRole } from "@/lib/permissions";
import { useScreenAccess } from "@/hooks/use-screen-access";

const settingsSections = [
  {
    title: "بيانات الشركة",
    desc: "اسم ولوجو المؤسسة — يظهر في تسجيل الدخول وطباعة فاتورة البيع",
    href: "/dashboard/settings/company",
    emoji: "🏢",
    color: "#8b5cf6",
  },
  {
    title: "قائمة الموبايلات",
    desc: "إدارة أنواع الأجهزة (iPhone / Android) والشركات وأسماء الموبايلات",
    href: "/dashboard/settings/phone-catalog",
    emoji: em.device,
    color: "#7c3aed",
  },
  {
    title: "قائمة الأصناف",
    desc: "إدارة أصناف المنتجات (سماعات، ساعات…) والعلامات التجارية وشعاراتها",
    href: "/dashboard/settings/item-catalog",
    emoji: "🏷️",
    color: "#14b8a6",
  },
  {
    title: "الموردين",
    desc: "إضافة وإدارة موردي البضاعة",
    href: "/dashboard/settings/suppliers",
    emoji: em.supplier,
    color: "#3b82f6",
  },
  {
    title: "الفروع",
    desc: "إضافة وتعديل فروع المحل — مخزون وفواتير منفصلة لكل فرع",
    href: "/dashboard/settings/branches",
    emoji: em.branch,
    color: "#6366f1",
  },
  {
    title: "المستخدمين",
    desc: "إدارة حسابات الموظفين والصلاحيات",
    href: "/dashboard/settings/users",
    emoji: em.customers,
    color: "#10b981",
  },
  {
    title: "التنبيهات",
    desc: "إعدادات تنبيهات المخزون والأقساط",
    href: "/dashboard/settings/notifications",
    emoji: em.bell,
    color: "#f59e0b",
  },
];

const printSettingsSection = {
  title: "إعدادات الطباعة",
  desc: "مقاس الورق وشكل فاتورة المبيعات والمعاينة",
  href: "/dashboard/settings/print",
  emoji: "🖨️",
  color: "#0ea5e9",
};

const salesSettingsSection = {
  title: "المبيعات",
  desc: "الضريبة الافتراضية في فاتورة مبيعات جديدة",
  href: "/dashboard/settings/sales",
  emoji: "🛒",
  color: "#22c55e",
};

const expenseCategoriesSection = {
  title: "قائمة المصروفات",
  desc: "تصنيفات المصروفات — إضافة وتعديل وحذف",
  href: "/dashboard/settings/expense-categories",
  emoji: "💸",
  color: "#f59e0b",
};

export default function SettingsPage() {
  const { isSuperAdmin, canAccessPath, role } = useScreenAccess();
  const canUseAdminExportBackup = isAdminRole(role) || isSuperAdmin;

  const sections = [
    ...settingsSections.filter((section) => canAccessPath(section.href)),
    ...(canAccessPath(printSettingsSection.href) ? [printSettingsSection] : []),
    ...(canAccessPath(salesSettingsSection.href) ? [salesSettingsSection] : []),
    ...(canAccessPath(expenseCategoriesSection.href) ? [expenseCategoriesSection] : []),
    ...(canUseAdminExportBackup
      ? [
          {
            title: "تصدير نسخة احتياطية (مدير النظام)",
            desc: "نسخة بدون جدول الحسابات — للأرشفة والتسليم؛ متاحة لمدير النظام (والسوبر أدمن)",
            href: "/dashboard/settings/database-export",
            emoji: "📦",
            color: "#0ea5e9",
          },
        ]
      : []),
    ...(isSuperAdmin
      ? [
          {
            title: "النسخ الاحتياطي",
            desc: "نسخة كاملة من قاعدة البيانات — تنزيل على اللاب توب أو استعادتها على السيرفر",
            href: "/dashboard/settings/database-backup",
            emoji: "💾",
            color: "#06b6d4",
          },
          {
            title: "تفعيل الموقع",
            desc: "تفعيل أو إيقاف الموقع لمدة محددة — للسوبر أدمن فقط",
            href: "/dashboard/settings/site-activation",
            emoji: "🔐",
            color: "#ef4444",
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader title="الإعدادات" subtitle="إعدادات النظام والقوائم المرجعية" />

      {sections.length === 0 ? (
        <div className="glass-card p-8 text-center text-muted text-sm">
          لا توجد إعدادات متاحة لحسابك.
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {sections.map((section) => (
          <Link key={section.href} href={section.href}>
            <div className="glass-card p-5 hover:border-primary/30 hover:shadow-card-hover transition-all cursor-pointer group">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 text-2xl"
                style={{ backgroundColor: `${section.color}20` }}
              >
                {section.emoji}
              </div>
              <h3 className="section-title group-hover:text-primary-light transition-colors">
                {section.title}
              </h3>
              <p className="text-sm text-muted mt-1">{section.desc}</p>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
