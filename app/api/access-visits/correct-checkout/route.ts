import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { AccessVisitError, correctAccessVisitCheckout, findOpenAccessVisitByCode } from "@/lib/access-visit-service";
import { runAuditedMutation } from "@/lib/audit-service";
import { assertTrustedOrigin } from "@/lib/auth/request-security";
import { getCurrentBranchId } from "@/lib/branch-service";
import { isJsonSyntaxError } from "@/lib/http-error";
import { AuthorizationError, requirePermission } from "@/lib/staff-service";

const preview = z.strictObject({ memberCode: z.string().trim().min(1).max(20) });
const input = z.union([preview, preview.extend({
  visitId: z.number().int().min(1).max(0x7fffffff),
  reason: z.enum(["MISSED_CHECKOUT", "CREDENTIAL_UNAVAILABLE"]),
})]);
const audit = { action: "ACCESS_VISIT_CHECKOUT_CORRECTED", entityType: "ACCESS_VISIT" };

/** แยกการค้นหาจากการแก้ไขโดยผู้จัดการ ซึ่งต้องยืนยันรายการและเหตุผลโดยไม่ส่งรหัสสมาชิกลง audit */
export async function POST(request: Request) {
  try {
    assertTrustedOrigin(request);
    const branchId = await getCurrentBranchId();
    const actor = await requirePermission("settings.manage", branchId, audit);
    const body = input.parse(await request.json());
    if (!("visitId" in body))
      return NextResponse.json(await findOpenAccessVisitByCode(db, branchId, body.memberCode));

    const visitId = await runAuditedMutation(
      { ...audit, actorStaffId: actor.staffId, branchId, entityId: body.visitId, metadata: { source: body.reason } },
      tx => correctAccessVisitCheckout(tx, branchId, body.visitId, body.memberCode),
    );
    return NextResponse.json({ visitId });
  } catch (error) {
    if (error instanceof Error && error.message === "Untrusted origin")
      return NextResponse.json({ error: "คำขอไม่ผ่านการตรวจสอบความปลอดภัย" }, { status: 403 });
    if (error instanceof AuthorizationError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof AccessVisitError)
      return NextResponse.json({ error: error.status === 404 ? "ไม่พบรายการเข้าใช้บริการที่เปิดอยู่" : "รายการเข้าใช้บริการเปลี่ยนแปลง กรุณาค้นหาใหม่" }, { status: error.status });
    if (error instanceof z.ZodError || isJsonSyntaxError(error))
      return NextResponse.json({ error: "ข้อมูลการแก้ไขรายการออกไม่ถูกต้อง" }, { status: 400 });
    return NextResponse.json({ error: "ไม่สามารถแก้ไขรายการออกได้" }, { status: 500 });
  }
}
