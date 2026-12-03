import { NextResponse } from "next/server";
import { z } from "zod";
import { AccessVisitError, confirmAccessVisit } from "@/lib/access-visit-service";
import { runAuditedMutation } from "@/lib/audit-service";
import { assertTrustedOrigin } from "@/lib/auth/request-security";
import { getCurrentBranchId } from "@/lib/branch-service";
import { isJsonSyntaxError } from "@/lib/http-error";
import { AuthorizationError, requirePermission } from "@/lib/staff-service";

const input = z.strictObject({ scanId: z.number().int().min(1).max(0x7fffffff) });
const audit = { action: "ACCESS_VISIT_CONFIRMED", entityType: "ACCESS_VISIT" };

/** ให้พนักงานยืนยันการเข้าจริงจากผลสแกนเดียวในสาขาปัจจุบัน โดยไม่สั่งเปิดประตูซ้ำ */
export async function POST(request: Request) {
  try {
    assertTrustedOrigin(request);
    const branchId = await getCurrentBranchId();
    const actor = await requirePermission("access.manage", branchId, audit);
    const { scanId } = input.parse(await request.json());
    const visitId = await runAuditedMutation(
      { ...audit, actorStaffId: actor.staffId, branchId, entityId: scanId },
      tx => confirmAccessVisit(tx, branchId, scanId),
    );
    return NextResponse.json({ visitId });
  } catch (error) {
    if (error instanceof Error && error.message === "Untrusted origin")
      return NextResponse.json({ error: "คำขอไม่ผ่านการตรวจสอบความปลอดภัย" }, { status: 403 });
    if (error instanceof AuthorizationError || error instanceof AccessVisitError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError || isJsonSyntaxError(error))
      return NextResponse.json({ error: "ข้อมูลการยืนยันเข้าไม่ถูกต้อง" }, { status: 400 });
    return NextResponse.json({ error: "ไม่สามารถยืนยันการเข้าได้" }, { status: 500 });
  }
}
