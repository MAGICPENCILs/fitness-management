import "server-only";

import { and, desc, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { accessLogs, members } from "@/db/schema";
import type { DbTransaction } from "@/lib/audit-service";
import { resolveScanCredential } from "@/lib/access-service";

const confirmationWindowMs = 5 * 60 * 1000;

export class AccessVisitError extends Error {
  /** ไม่แยกผลไม่พบกับข้ามสาขา เพื่อไม่เปิดเผยว่ารายการอยู่ที่ใด */
  constructor(public readonly status: 404 | 409, message?: string) {
    super(message ?? (status === 404 ? "ไม่พบรายการสแกนในสาขานี้" : "ไม่สามารถยืนยันการเข้าได้ กรุณาตรวจประวัติหรือสแกนใหม่"));
    this.name = "AccessVisitError";
  }
}

/** ยืนยันการเข้าแยกจากการอนุมัติบัตร โดยใช้ member lock เดียวกับสแกนและอ่านสถานะล่าสุดหลังได้ล็อก */
export async function confirmAccessVisit(tx: DbTransaction, branchId: number, scanId: number, now = new Date()): Promise<number> {
  const [candidate] = await tx.select({ memberId: accessLogs.memberId }).from(accessLogs)
    .where(and(eq(accessLogs.id, scanId), eq(accessLogs.branchId, branchId))).limit(1);
  if (!candidate?.memberId) throw new AccessVisitError(404);

  const [member] = await tx.select({ id: members.id, status: members.status }).from(members)
    .where(and(eq(members.id, candidate.memberId), eq(members.homeBranchId, branchId))).limit(1).for("update");
  if (!member) throw new AccessVisitError(404);
  if (member.status !== "ACTIVE") throw new AccessVisitError(409);

  const memberScans = and(eq(accessLogs.branchId, branchId), eq(accessLogs.memberId, member.id));
  const [latest] = await tx.select({ id: accessLogs.id, result: accessLogs.result, scannedAt: accessLogs.scannedAt,
    checkedInAt: accessLogs.checkedInAt, checkedOutAt: accessLogs.checkedOutAt }).from(accessLogs)
    .where(memberScans).orderBy(desc(accessLogs.id)).limit(1).for("update");
  if (!latest || latest.id !== scanId || latest.result !== "APPROVED" || !latest.scannedAt || latest.checkedInAt || latest.checkedOutAt)
    throw new AccessVisitError(409);
  const age = +now - +latest.scannedAt;
  if (age < 0 || age > confirmationWindowMs) throw new AccessVisitError(409);

  const [previous] = await tx.select({ checkedOutAt: accessLogs.checkedOutAt }).from(accessLogs)
    .where(and(memberScans, isNotNull(accessLogs.checkedInAt))).orderBy(desc(accessLogs.id)).limit(1).for("update");
  // timestamp เก็บเป็นวินาที: ถ้าสแกนและออกอยู่ในวินาทีเดียวกันให้สแกนใหม่ ไม่เดาลำดับการผ่านประตู
  if (previous && (!previous.checkedOutAt || latest.scannedAt <= previous.checkedOutAt)) throw new AccessVisitError(409);

  const [changed] = await tx.update(accessLogs).set({ checkedInAt: now })
    .where(and(memberScans, eq(accessLogs.id, scanId), eq(accessLogs.result, "APPROVED"), isNull(accessLogs.checkedInAt), isNull(accessLogs.checkedOutAt)));
  if (changed.affectedRows !== 1) throw new AccessVisitError(409);
  return scanId;
}

/** ดู visit โดยไม่ปิดทันที เพื่อให้พนักงานตรวจสมาชิกก่อนบันทึกออก */
export async function findOpenAccessVisit(db: Pick<DbTransaction, "select">, branchId: number, serial: string, now = new Date()) {
  const { memberId } = await resolveScanCredential(db, branchId, serial, now);
  if (!memberId) throw new AccessVisitError(404);
  const [visit] = await db.select({ id: accessLogs.id }).from(accessLogs)
    .where(and(eq(accessLogs.branchId, branchId), eq(accessLogs.memberId, memberId),
      isNotNull(accessLogs.checkedInAt), isNull(accessLogs.checkedOutAt))).orderBy(desc(accessLogs.id)).limit(1);
  if (!visit) throw new AccessVisitError(404, "ไม่พบรายการเช็กอินที่ยังเปิดในสาขานี้");
  const [member] = await db.select({ status: members.status, memberCode: members.memberCode, firstName: members.firstName, lastName: members.lastName })
    .from(members).where(eq(members.id, memberId)).limit(1);
  if (!member || member.status === "CANCELLED") throw new AccessVisitError(404);
  return { visitId: visit.id, memberCode: member.memberCode, memberName: `${member.firstName} ${member.lastName}` };
}

/** ปิดเฉพาะ visit ที่ยืนยัน หลังตรวจบัตรปัจจุบันอีกครั้งโดยไม่ตรวจสิทธิ์เข้าและไม่แตะ DAILY */
export async function checkoutAccessVisit(tx: DbTransaction, branchId: number, visitId: number, serial: string, now = new Date()) {
  const [candidate] = await tx.select({ memberId: accessLogs.memberId }).from(accessLogs)
    .where(and(eq(accessLogs.id, visitId), eq(accessLogs.branchId, branchId))).limit(1);
  if (!candidate?.memberId) throw new AccessVisitError(404);
  const [member] = await tx.select({ id: members.id, status: members.status }).from(members)
    .where(eq(members.id, candidate.memberId)).limit(1).for("update");
  if (!member || member.status === "CANCELLED") throw new AccessVisitError(404);
  const { memberId } = await resolveScanCredential(tx, branchId, serial, now, true);
  if (memberId !== member.id) throw new AccessVisitError(404);

  const openVisit = and(eq(accessLogs.id, visitId), eq(accessLogs.branchId, branchId), eq(accessLogs.memberId, member.id),
    isNotNull(accessLogs.checkedInAt), lte(accessLogs.checkedInAt, now), isNull(accessLogs.checkedOutAt));
  const [visit] = await tx.select({ id: accessLogs.id }).from(accessLogs).where(openVisit).limit(1).for("update");
  if (!visit) throw new AccessVisitError(409, "รายการนี้ปิดแล้วหรือยังไม่ยืนยันการเข้า");
  const [changed] = await tx.update(accessLogs).set({ checkedOutAt: now }).where(openVisit);
  if (changed.affectedRows !== 1) throw new AccessVisitError(409, "ไม่สามารถบันทึกออกได้ กรุณาตรวจประวัติ");
  return visitId;
}
