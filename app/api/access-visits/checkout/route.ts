import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { AccessVisitError, checkoutAccessVisit, findOpenAccessVisit } from "@/lib/access-visit-service";
import { runAuditedMutation } from "@/lib/audit-service";
import { assertTrustedOrigin } from "@/lib/auth/request-security";
import { getCurrentBranchId } from "@/lib/branch-service";
import { isJsonSyntaxError } from "@/lib/http-error";
import { AuthorizationError, requirePermission } from "@/lib/staff-service";

const input = z.strictObject({
  serial: z.string().trim().min(1).max(64).refine(value => value.length <= 20 || value.startsWith("FQR.")),
  visitId: z.number().int().min(1).max(0x7fffffff).optional(),
});
const audit = { action: "ACCESS_VISIT_CHECKED_OUT", entityType: "ACCESS_VISIT" };

/** การสแกนบัตรแสดงรายการก่อน พนักงานต้องยืนยัน ID เดิมจึงจะปิดรายการได้ โดยไม่บันทึก credential ลง audit */
export async function POST(request: Request) {
  try {
    assertTrustedOrigin(request);
    const branchId = await getCurrentBranchId();
    const actor = await requirePermission("access.manage", branchId, audit);
    const { serial, visitId } = input.parse(await request.json());
    if (visitId === undefined)
      return NextResponse.json(await findOpenAccessVisit(db, branchId, serial));

    const closedId = await runAuditedMutation(
      { ...audit, actorStaffId: actor.staffId, branchId, entityId: visitId },
      tx => checkoutAccessVisit(tx, branchId, visitId, serial),
    );
    return NextResponse.json({ visitId: closedId });
  } catch (error) {
    if (error instanceof Error && error.message === "Untrusted origin")
      return NextResponse.json({ error: "คำขอไม่ผ่านการตรวจสอบความปลอดภัย" }, { status: 403 });
    if (error instanceof AuthorizationError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof AccessVisitError)
      return NextResponse.json({ error: error.status === 404 ? "ไม่พบรายการเข้าใช้บริการที่เปิดอยู่" : "รายการเข้าใช้บริการเปลี่ยนแปลง กรุณาสแกนใหม่" }, { status: error.status });
    if (error instanceof z.ZodError || isJsonSyntaxError(error))
      return NextResponse.json({ error: "ข้อมูลการบันทึกออกไม่ถูกต้อง" }, { status: 400 });
    return NextResponse.json({ error: "ไม่สามารถบันทึกออกได้" }, { status: 500 });
  }
}
