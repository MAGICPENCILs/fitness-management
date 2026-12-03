import "server-only";

import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { accessLogs, accessScanPoints, accessSettings, cardPool, memberAccessTokens, memberPackages, members, packages } from "@/db/schema";
import { evaluateAccessPolicy, storedDateKey, thaiDateKey } from "@/lib/access-policy";
import type { DbTransaction } from "@/lib/audit-service";
import { recordScanWarning } from "@/lib/notification-engine";
import { hashMemberAccessToken } from "@/lib/member-token";

export type AccessScanResult =
  | { result: "REJECTED"; reason: string }
  | {
      result: "APPROVED";
      scanId: number;
      member: {
        id: number;
        memberCode: string;
        firstName: string;
        lastName: string;
        photoUrl: string | null;
        status: string;
        expireDate: string | Date;
        daysLeft: number;
      };
      warning: string | null;
    };

export const defaultAccessSettings = { id: 1, graceDays: 3 } as const;

export class ScanPointNotFoundError extends Error {
  /** ใช้ข้อความเดียวกันสำหรับจุดที่ไม่มีและจุดของสาขาอื่น */
  constructor() {
    super("ไม่พบจุดสแกนในสาขานี้");
    this.name = "ScanPointNotFoundError";
  }
}

/** โหลด singleton setting และ fallback อย่างปลอดภัยเมื่อยังไม่มีแถวตั้งค่า */
export async function getAccessSettings(executor: Pick<typeof db, "select"> = db) {
  const [settings] = await executor.select({ id: accessSettings.id, graceDays: accessSettings.graceDays })
    .from(accessSettings).where(eq(accessSettings.id, 1)).limit(1);
  return settings ?? defaultAccessSettings;
}

/** คืนเฉพาะรายการจุดที่สาขาปัจจุบันใช้ได้ โดยไม่ส่งข้อมูลตั้งค่าเครื่องอ่าน */
export async function listAccessScanPoints(branchId: number) {
  return db.select({ id: accessScanPoints.id, name: accessScanPoints.name }).from(accessScanPoints)
    .where(eq(accessScanPoints.branchId, branchId)).orderBy(accessScanPoints.name, accessScanPoints.id);
}

/** แสดงเวลา จุด ผล และสถานะ visit ของ 20 รายการล่าสุด โดยไม่เปิดเผยรหัสบัตรหรือข้อมูลสมาชิก */
export async function listRecentAccessScans(branchId: number) {
  return db.select({ id: accessLogs.id, scannedAt: accessLogs.scannedAt, result: accessLogs.result, point: accessScanPoints.name,
    checkedInAt: accessLogs.checkedInAt, checkedOutAt: accessLogs.checkedOutAt })
    .from(accessLogs).leftJoin(accessScanPoints, and(eq(accessLogs.scanPointId, accessScanPoints.id), eq(accessScanPoints.branchId, branchId)))
    .where(eq(accessLogs.branchId, branchId)).orderBy(desc(accessLogs.id)).limit(20);
}

/** บันทึกผลปฏิเสธทุกกรณีใน transaction เดียวกับการตรวจสิทธิ์ */
async function rejectAccess(
  tx: DbTransaction,
  branchId: number,
  serial: string,
  reason: string,
  now: Date,
  memberId?: number,
  scanPointId?: number,
): Promise<AccessScanResult> {
  await tx.insert(accessLogs).values({
    branchId,
    memberId,
    serial,
    result: "REJECTED",
    reason,
    scannedAt: now,
    scanPointId,
  });
  return { result: "REJECTED", reason };
}

/** ยอมรับเฉพาะ duplicate จาก MySQL เพื่อแปลงการแข่งขันใช้สิทธิ์ DAILY เป็นผลปฏิเสธปกติ */
function isDuplicateEntryError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if (("code" in error && error.code === "ER_DUP_ENTRY") || ("errno" in error && error.errno === 1062)) return true;
  return "cause" in error && isDuplicateEntryError(error.cause);
}

/** ใช้กฎบัตร/QR เดียวกันทั้งเข้าและออก; โหมดล็อกใช้หลังล็อกสมาชิกในขั้นยืนยันออกเท่านั้น */
export async function resolveScanCredential(tx: Pick<DbTransaction, "select">, branchId: number, serial: string, now: Date, lock = false) {
  if (serial.startsWith("FQR.")) {
    const tokenHash = hashMemberAccessToken(serial);
    const query = tx
      .select({ memberId: memberAccessTokens.memberId })
      .from(memberAccessTokens)
      .where(
        and(
          eq(memberAccessTokens.tokenHash, tokenHash),
          eq(memberAccessTokens.branchId, branchId),
          isNull(memberAccessTokens.revokedAt),
          gt(memberAccessTokens.expiresAt, now),
        ),
      )
      .limit(1);
    const [token] = await (lock ? query.for("update") : query);
    return { memberId: token?.memberId ?? null, auditSerial: `QR:${tokenHash.slice(0, 12)}` };
  }
  const query = tx.select({ memberId: cardPool.memberId, status: cardPool.status }).from(cardPool)
    .where(and(eq(cardPool.serial, serial), eq(cardPool.branchId, branchId))).limit(1);
  const [card] = await (lock ? query.for("update") : query);
  return { memberId: card?.status === "IN_USE" ? card.memberId : null, auditSerial: serial };
}

/** ตรวจบัตร/แพ็กเกจในสาขาเดียวและล็อกสมาชิกก่อนเขียนประวัติ */
export async function processCardScan(
  tx: DbTransaction,
  branchId: number,
  serial: string,
  now = new Date(),
  scanPointId?: number,
): Promise<AccessScanResult> {
  if (scanPointId !== undefined) {
    // ยึดสาขาจาก session ก่อนอ่าน credential; ID ของจุดจาก client ไม่ให้สิทธิ์ข้ามสาขา
    const [point] = await tx.select({ id: accessScanPoints.id }).from(accessScanPoints)
      .where(and(eq(accessScanPoints.id, scanPointId), eq(accessScanPoints.branchId, branchId))).limit(1);
    if (!point) throw new ScanPointNotFoundError();
  }
  const { memberId, auditSerial } = await resolveScanCredential(tx, branchId, serial, now);
  if (!memberId)
    return rejectAccess(tx, branchId, auditSerial, "ไม่พบบัตรหรือ QR หมดอายุ", now, undefined, scanPointId);

  const [member] = await tx
    .select()
    .from(members)
    .where(
      and(eq(members.id, memberId), eq(members.homeBranchId, branchId)),
    )
    .limit(1)
    .for("update");
  if (!member)
    return rejectAccess(tx, branchId, auditSerial, "ไม่พบสมาชิกในสาขานี้", now, undefined, scanPointId);

  const packageCandidates = await tx
    .select({
      id: memberPackages.id,
      status: memberPackages.status,
      startDate: memberPackages.startDate,
      expireDate: memberPackages.expireDate,
      packageType: packages.type,
    })
    .from(memberPackages)
    .innerJoin(packages, eq(memberPackages.packageId, packages.id))
    .where(
      and(
        eq(memberPackages.memberId, member.id),
        eq(memberPackages.status, "ACTIVE"),
      ),
    )
    .orderBy(desc(memberPackages.expireDate));
  const today = thaiDateKey(now);
  // ตัดแพ็กเกจต่ออายุในอนาคตก่อนเลือกวันหมดอายุไกลสุด เพื่อไม่ให้บังสิทธิ์ที่กำลังใช้งาน
  const memberPackage = packageCandidates.find(candidate => storedDateKey(candidate.startDate) <= today)
    ?? packageCandidates[0];
  const [settings] = await tx.select({ graceDays: accessSettings.graceDays })
    .from(accessSettings).where(eq(accessSettings.id, 1)).limit(1);
  const decision = evaluateAccessPolicy({
    memberStatus: member.status,
    packageStatus: memberPackage?.status ?? null,
    startDate: memberPackage?.startDate ?? null,
    expireDate: memberPackage?.expireDate ?? null,
    graceDays: settings?.graceDays ?? 3,
    now,
  });
  if (!decision.approved)
    return rejectAccess(
      tx,
      branchId,
      auditSerial,
      decision.reason,
      now,
      member.id,
      scanPointId,
    );

  const daily = memberPackage?.packageType === "DAILY";
  let scanId: number;
  try {
    // วันที่ไทยป้องกัน DAILY ซ้ำในฐาน ส่วน ID ใช้ยืนยันการเข้าได้เฉพาะรายการที่อนุมัตินี้
    const [inserted] = await tx.insert(accessLogs).values({
      branchId,
      memberId: member.id,
      serial: auditSerial,
      result: "APPROVED",
      reason: null,
      scannedAt: now,
      dailyUseDate: daily ? today : undefined,
      scanPointId,
    });
    scanId = inserted.insertId;
  } catch (error) {
    if (!daily || !isDuplicateEntryError(error)) throw error;
    return rejectAccess(tx, branchId, auditSerial, "สิทธิ์รายวันถูกใช้แล้ววันนี้", now, member.id, scanPointId);
  }
  if (decision.warning && memberPackage) {
    await recordScanWarning({
      memberId: member.id,
      memberPackageId: memberPackage.id,
      daysLeft: decision.daysLeft,
      memberName: `${member.firstName} ${member.lastName}`,
      now,
      executor: tx,
    });
  }
  return {
    result: "APPROVED",
    scanId,
    member: {
      id: member.id,
      memberCode: member.memberCode,
      firstName: member.firstName,
      lastName: member.lastName,
      photoUrl: member.photoUrl,
      status: member.status,
      expireDate: memberPackage!.expireDate,
      daysLeft: decision.daysLeft,
    },
    warning: decision.warning,
  };
}
