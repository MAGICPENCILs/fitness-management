import { NextResponse } from "next/server";
import { requireFullSession, SessionAuthenticationError } from "@/lib/auth/session-service";
import { getCurrentBranchId } from "@/lib/branch-service";
import { getBranchOccupancy } from "@/lib/dashboard-data";
import { AuthorizationError } from "@/lib/staff-service";

const headers = { "Cache-Control": "private, no-store" };

/** คืนเฉพาะยอดรวมของสาขาที่ session เลือก ไม่คืนรายชื่อหรือข้อมูลรายรับ */
export async function GET() {
  try {
    await requireFullSession();
    const branchId = await getCurrentBranchId();
    return NextResponse.json({ branchId, count: await getBranchOccupancy(branchId) }, { headers });
  } catch (error) {
    if (error instanceof SessionAuthenticationError || error instanceof AuthorizationError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    return NextResponse.json({ error: "ไม่สามารถโหลดจำนวนสมาชิกที่เช็กอินอยู่ได้" }, { status: 500, headers });
  }
}
