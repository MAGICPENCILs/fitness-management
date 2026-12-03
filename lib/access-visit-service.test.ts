import { describe, expect, it, vi } from "vitest";
import { accessLogs, cardPool, memberAccessTokens, members } from "@/db/schema";
import type { DbTransaction } from "@/lib/audit-service";
import { matches } from "@/lib/notifications/notification-test-db";
import { hashMemberAccessToken } from "@/lib/member-token";
import { checkoutAccessVisit, confirmAccessVisit, correctAccessVisitCheckout, findOpenAccessVisit, findOpenAccessVisitByCode } from "./access-visit-service";

const now = new Date("2026-12-03T02:00:00Z");
const recent = new Date(+now - 60_000);
const approved = { id: 31, branchId: 10, memberId: 7, result: "APPROVED", scannedAt: recent, checkedInAt: null as Date | null, checkedOutAt: null as Date | null };

/** ใช้ SQL predicate จริงกับข้อมูลจำลอง และบันทึกลำดับ lock ก่อนแก้ visit */
function fixture(logs = [{ ...approved }], status = "ACTIVE") {
  const member = { id: 7, homeBranchId: 10, status, memberCode: "M007", firstName: "Test", lastName: "Member" };
  const cards = [{ id: 1, branchId: 10, serial: "CARD-007", memberId: 7, status: "IN_USE" }];
  const tokens = [{ id: 1, branchId: 10, tokenHash: hashMemberAccessToken("FQR.fixture"), memberId: 7, revokedAt: null as Date | null, expiresAt: new Date(+now + 1_000) }];
  const locks: string[] = [];
  const select = () => {
    let table: typeof accessLogs | typeof members | typeof cardPool | typeof memberAccessTokens;
    let predicate: Parameters<typeof matches>[0];
    let ordered = false;
    let limited = false;
    const run = () => {
      let rows = (table === accessLogs ? logs : table === cardPool ? cards : table === memberAccessTokens ? tokens : [member]).filter(row => matches(predicate, row, table, member));
      if (ordered) rows = rows.toSorted((a, b) => b.id - a.id);
      return limited ? rows.slice(0, 1) : rows;
    };
    const query = {
      from(value: typeof table) { table = value; return query; },
      where(value: typeof predicate) { predicate = value; return query; },
      orderBy() { ordered = true; return query; },
      limit() { limited = true; return query; },
      for() { locks.push(table === members ? "member" : table === cardPool ? "card" : "log"); return Promise.resolve(run()); },
      then(resolve: (rows: ReturnType<typeof run>) => unknown) { return Promise.resolve(run()).then(resolve); },
    };
    return query;
  };
  const update = vi.fn(() => ({ set: (values: Partial<typeof approved>) => ({
    where: async (predicate: Parameters<typeof matches>[0]) => {
      const selected = logs.filter(row => matches(predicate, row, accessLogs, member));
      for (const row of selected) Object.assign(row, values);
      return [{ affectedRows: selected.length }];
    },
  }) }));
  return { tx: { select, update } as unknown as DbTransaction, logs, locks, update, tokens };
}

describe("confirm staff-observed entry", () => {
  it("ยืนยันเฉพาะ ID ที่อนุมัติและไม่สร้าง admission เพิ่ม", async () => {
    const { tx, logs, locks } = fixture();
    await expect(confirmAccessVisit(tx, 10, 31, now)).resolves.toBe(31);
    expect(logs).toEqual([{ ...approved, checkedInAt: now }]);
    expect(locks[0]).toBe("member");
    await expect(confirmAccessVisit(tx, 10, 31, now)).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    ["cross branch", [{ ...approved, branchId: 20 }], "ACTIVE", 404],
    ["expired scan", [{ ...approved, scannedAt: new Date(+now - 300_001) }], "ACTIVE", 409],
    ["future scan", [{ ...approved, scannedAt: new Date(+now + 1) }], "ACTIVE", 409],
    ["later rejection", [{ ...approved }, { ...approved, id: 32, result: "REJECTED" }], "ACTIVE", 409],
    ["closed replay", [{ ...approved, checkedInAt: recent, checkedOutAt: now }], "ACTIVE", 409],
    ["already inside", [{ ...approved, id: 30, checkedInAt: recent }, { ...approved }], "ACTIVE", 409],
    ["predates last exit", [{ ...approved, id: 30, checkedInAt: recent, checkedOutAt: now }, { ...approved }], "ACTIVE", 409],
    ["cancelled", [{ ...approved }], "CANCELLED", 409],
  ] as const)("ไม่เปลี่ยน visit เมื่อ %s", async (_case, rows, status, code) => {
    const { tx, update } = fixture(rows.map(row => ({ ...row })), status);
    await expect(confirmAccessVisit(tx, 10, 31, now)).rejects.toMatchObject({ status: code });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("checkout the selected visit", () => {
  it("แสดง visit ที่ยังเปิดโดยไม่แก้ข้อมูล แม้สมาชิกหมดอายุหลังเข้า", async () => {
    const { tx, update } = fixture([{ ...approved, checkedInAt: recent }], "EXPIRED");
    await expect(findOpenAccessVisit(tx, 10, "CARD-007", now)).resolves.toEqual({ visitId: 31, memberCode: "M007", memberName: "Test Member" });
    expect(update).not.toHaveBeenCalled();
  });

  it("ปิด visit เดิมแม้ถูกระงับหลังเข้า โดยไม่เพิ่ม admission หรือแตะ DAILY", async () => {
    const { tx, logs, locks } = fixture([{ ...approved, checkedInAt: recent }], "SUSPENDED");
    await expect(checkoutAccessVisit(tx, 10, 31, "CARD-007", now)).resolves.toBe(31);
    expect(logs).toEqual([{ ...approved, checkedInAt: recent, checkedOutAt: now }]);
    expect(locks.slice(0, 2)).toEqual(["member", "card"]);
  });

  it("ไม่ปิด visit ใหม่เมื่อส่ง checkout ของ visit เก่าซ้ำ", async () => {
    const current = { ...approved, id: 32, checkedInAt: now };
    const { tx, logs, update } = fixture([{ ...approved, checkedInAt: recent, checkedOutAt: now }, { ...current }]);
    await expect(checkoutAccessVisit(tx, 10, 31, "CARD-007", now)).rejects.toMatchObject({ status: 409 });
    expect(logs[1]).toEqual(current);
    expect(update).not.toHaveBeenCalled();
  });

  it("QR ที่ถูกเพิกถอนหลังค้นหา visit ต้องยืนยันออกไม่ได้", async () => {
    const { tx, tokens, update } = fixture([{ ...approved, checkedInAt: recent }]);
    await expect(findOpenAccessVisit(tx, 10, "FQR.fixture", now)).resolves.toMatchObject({ visitId: 31 });
    tokens[0].revokedAt = now;
    await expect(checkoutAccessVisit(tx, 10, 31, "FQR.fixture", now)).rejects.toMatchObject({ status: 404 });
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    ["บัตรไม่ตรง", 10, "INVALID", 404],
    ["สาขาไม่ตรง", 20, "CARD-007", 404],
  ] as const)("ไม่ปิด visit เมื่อ%s", async (_name, branchId, serial, expected) => {
    const { tx, update } = fixture([{ ...approved, checkedInAt: recent }]);
    await expect(checkoutAccessVisit(tx, branchId, 31, serial, now)).rejects.toMatchObject({ status: expected });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("manager correction without credential", () => {
  it("ค้นหาด้วยรหัสสมาชิกโดยคืนเฉพาะ visit เปิดในสาขาปัจจุบัน", async () => {
    const { tx, update } = fixture([{ ...approved, checkedInAt: recent, branchId: 20 }, { ...approved, id: 32, checkedInAt: recent }]);
    await expect(findOpenAccessVisitByCode(tx, 10, "M007")).resolves.toEqual({ visitId: 32, memberCode: "M007", memberName: "Test Member" });
    expect(update).not.toHaveBeenCalled();
  });

  it("ปิดเฉพาะ visit และสมาชิกที่ตรวจยืนยัน ไม่ต้องมีบัตรหรือสิทธิ์แพ็กเกจ", async () => {
    const { tx, logs, locks } = fixture([{ ...approved, checkedInAt: recent }], "EXPIRED");
    await expect(correctAccessVisitCheckout(tx, 10, 31, "M007", now)).resolves.toBe(31);
    expect(logs).toEqual([{ ...approved, checkedInAt: recent, checkedOutAt: now }]);
    expect(locks).toEqual(["member", "log"]);
  });

  it.each([[20, "M007"], [10, "M999"]] as const)("ไม่แก้เมื่อรหัสสมาชิกหรือสาขาไม่ตรง (%s, %s)", async (branchId, memberCode) => {
    const { tx, update } = fixture([{ ...approved, checkedInAt: recent }]);
    await expect(correctAccessVisitCheckout(tx, branchId, 31, memberCode, now)).rejects.toMatchObject({ status: 404 });
    expect(update).not.toHaveBeenCalled();
  });

  it("คำขอแก้ไขซ้ำไม่ปิด visit ที่เกิดใหม่", async () => {
    const next = { ...approved, id: 32, checkedInAt: now };
    const { tx, logs, update } = fixture([{ ...approved, checkedInAt: recent, checkedOutAt: now }, { ...next }]);
    await expect(correctAccessVisitCheckout(tx, 10, 31, "M007", now)).rejects.toMatchObject({ status: 409 });
    expect(logs[1]).toEqual(next);
    expect(update).not.toHaveBeenCalled();
  });
});
