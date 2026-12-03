import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sanitizeAuditMetadata } from "@/lib/audit-policy";

const mocks = vi.hoisted(() => ({ branch: vi.fn(), permission: vi.fn(), find: vi.fn(), correct: vi.fn(), audited: vi.fn() }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/branch-service", () => ({ getCurrentBranchId: mocks.branch }));
vi.mock("@/lib/staff-service", () => ({
  requirePermission: mocks.permission,
  AuthorizationError: class extends Error { constructor(message: string, public status: number) { super(message); } },
}));
vi.mock("@/lib/audit-service", () => ({ runAuditedMutation: mocks.audited }));
vi.mock("@/lib/access-visit-service", async original => ({
  ...await original<typeof import("@/lib/access-visit-service")>(),
  findOpenAccessVisitByCode: mocks.find, correctAccessVisitCheckout: mocks.correct,
}));

import { db } from "@/db";
import { AccessVisitError } from "@/lib/access-visit-service";
import { AuthorizationError } from "@/lib/staff-service";
import { POST } from "./route";

const origin = "https://fitness.example";
const memberCode = "M007";
const confirmed = { memberCode, visitId: 31, reason: "MISSED_CHECKOUT" };
const audit = { action: "ACCESS_VISIT_CHECKOUT_CORRECTED", entityType: "ACCESS_VISIT" };

/** จำลองคำขอแก้ไขรายการออกโดยไม่ส่งรหัสบัตรหรือเรียกอุปกรณ์ */
function request(body: unknown, requestOrigin = origin) {
  return new Request(origin + "/api/access-visits/correct-checkout", {
    method: "POST", headers: { origin: requestOrigin }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("APP_ORIGIN", origin);
  mocks.branch.mockResolvedValue(10);
  mocks.permission.mockResolvedValue({ staffId: 7 });
  mocks.audited.mockImplementation((_, run) => run("tx"));
});
afterEach(() => vi.unstubAllEnvs());

it("ดูรายการเปิดจากรหัสสมาชิกในสาขาปัจจุบันได้โดยยังไม่ปิดรายการ", async () => {
  mocks.find.mockResolvedValue({ visitId: 31, memberCode, memberName: "Test Member" });
  const response = await POST(request({ memberCode: " M007 " }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ visitId: 31, memberCode, memberName: "Test Member" });
  expect(mocks.permission).toHaveBeenCalledWith("settings.manage", 10, audit);
  expect(mocks.find).toHaveBeenCalledWith(db, 10, memberCode);
  expect(mocks.audited).not.toHaveBeenCalled();
  expect(mocks.correct).not.toHaveBeenCalled();
});

it.each(["MISSED_CHECKOUT", "CREDENTIAL_UNAVAILABLE"])("แก้ไขรายการที่เจาะจงพร้อมเก็บเฉพาะรหัสเหตุผล %s ใน audit", async reason => {
  mocks.correct.mockResolvedValue(31);
  const response = await POST(request({ ...confirmed, reason }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ visitId: 31 });
  expect(mocks.permission).toHaveBeenCalledWith("settings.manage", 10, audit);
  expect(mocks.audited).toHaveBeenCalledWith({
    ...audit, branchId: 10, actorStaffId: 7, entityId: 31, metadata: { source: reason },
  }, expect.any(Function));
  expect(sanitizeAuditMetadata(mocks.audited.mock.calls[0][0].metadata)).toEqual({ source: reason });
  expect(mocks.correct).toHaveBeenCalledWith("tx", 10, 31, memberCode);
});

it.each([{}, { memberCode: " " }, { memberCode: "x".repeat(21) }, { memberCode, serial: "C7" },
  { memberCode, reason: "MISSED_CHECKOUT" }, { memberCode, visitId: 31 }, { ...confirmed, reason: "free text" },
  { ...confirmed, visitId: 1.1 }, { ...confirmed, visitId: 0 }, { ...confirmed, branchId: 11 },
])("ปฏิเสธข้อมูลผิดรูปก่อนอ่านหรือเขียน: %j", async body => {
  expect((await POST(request(body))).status).toBe(400);
  expect(mocks.find).not.toHaveBeenCalled();
  expect(mocks.audited).not.toHaveBeenCalled();
});

it("ปฏิเสธ origin อื่นก่อนอ่าน session", async () => {
  expect((await POST(request(confirmed, "https://other.example"))).status).toBe(403);
  expect(mocks.branch).not.toHaveBeenCalled();
  expect(mocks.permission).not.toHaveBeenCalled();
});

it.each([{ memberCode }, confirmed])("ผู้ไม่มี settings.manage ดูชื่อและแก้ไขไม่ได้", async body => {
  mocks.permission.mockRejectedValue(new AuthorizationError("ไม่มีสิทธิ์", 403));
  expect((await POST(request(body))).status).toBe(403);
  expect(mocks.find).not.toHaveBeenCalled();
  expect(mocks.audited).not.toHaveBeenCalled();
});

it.each([404, 409] as const)("คืนสถานะ %i เมื่อไม่พบรายการหรือข้อมูลเปลี่ยน", async status => {
  mocks.correct.mockRejectedValue(new AccessVisitError(status));
  expect((await POST(request(confirmed))).status).toBe(status);
});

it("ไม่แสดงรายละเอียดภายในเมื่อฐานข้อมูลล้มเหลว", async () => {
  mocks.correct.mockRejectedValue(new Error("SQL with member code M007"));
  const response = await POST(request(confirmed));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("M007");
});
