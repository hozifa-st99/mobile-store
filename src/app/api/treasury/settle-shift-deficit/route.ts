import { NextRequest, NextResponse } from "next/server";

import { getAuthFromRequest, unauthorizedResponse } from "@/lib/api-auth";
import { settleOpenShiftDeficitFromVault } from "@/lib/treasury-shift";

export async function POST(request: NextRequest) {
  const auth = await getAuthFromRequest(request);
  if (!auth) return unauthorizedResponse();

  let notes: string | null = null;
  try {
    const body = await request.json().catch(() => ({}));
    if (body && typeof body.notes === "string") {
      notes = body.notes.trim() || null;
    }
  } catch {
  }

  try {
    const result = await settleOpenShiftDeficitFromVault(auth.branchId, auth.userId, notes);
    return NextResponse.json({
      message: `تم تسوية عجز الوردية من خزنة الفرع (${result.documentNumber}) — ${result.amount} ج.م`,
      ...result,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "SHIFT_NOT_NEGATIVE") {
        return NextResponse.json(
          { message: "صافي الوردية ليس سالباً — لا حاجة للتسوية" },
          { status: 400 }
        );
      }
      if (error.message === "INSUFFICIENT_VAULT_BALANCE") {
        return NextResponse.json(
          { message: "رصيد خزنة الفرع غير كافٍ لتسوية العجز — الوردية تبقى مفتوحة" },
          { status: 400 }
        );
      }
      if (error.message === "INVALID_VAULT_AMOUNT") {
        return NextResponse.json({ message: "مبلغ التسوية غير صالح" }, { status: 400 });
      }
    }
    console.error("settle shift deficit error:", error);
    return NextResponse.json({ message: "تعذر تسوية عجز الوردية" }, { status: 500 });
  }
}