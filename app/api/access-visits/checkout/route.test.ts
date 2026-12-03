import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ branch: vi.fn(), permission: vi.fn(), find: vi.fn(), checkout: vi.fn(), audited: vi.fn() }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/branch-service", () => ({ getCurrentBranchId: mocks.branch }));
vi.mock("@/lib/staff-service", () => ({
  requirePermission: mocks.permission,
  AuthorizationError: class extends Error { constructor(message: string, public status: number) { super(message); } },
}));
vi.mock("@/lib/audit-service", () => ({ runAuditedMutation: mocks.audited }));
vi.mock("@/lib/access-visit-service", async original => ({
  ...await original<typeof import("@/lib/access-visit-service")>(),
  findOpenAccessVisit: mocks.find, checkoutAccessVisit: mocks.checkout,
}));

import { db } from "@/db";
import { AccessVisitError } from "@/lib/access-visit-service";
import { AuthorizationError } from "@/lib/staff-service";
import { POST } from "./route";

const origin = "https://fitness.example";
const serial = "FQR." + "q".repeat(60);
/** ส่งคำขอเหมือนจุดสแกนออก ข้อมูลตัวอย่างไม่ผูกกับบัตรจริง */
function request(body: unknown, requestOrigin = origin) {
  return new Request(origin + "/api/access-visits/checkout", {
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

it("สแกนบัตรเพื่อดูรายการในสาขาปัจจุบัน โดยยังไม่บันทึกออก", async () => {
  mocks.find.mockResolvedValue({ visitId: 31, memberCode: "M007", memberName: "Test Member" });
  const response = await POST(request({ serial: " CARD-007 " }));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ visitId: 31, memberCode: "M007", memberName: "Test Member" });
  expect(mocks.permission).toHaveBeenCalledWith("access.manage", 10, expect.anything());
  expect(mocks.find).toHaveBeenCalledWith(db, 10, "CARD-007");
  expect(mocks.audited).not.toHaveBeenCalled();
  expect(mocks.checkout).not.toHaveBeenCalled();
});

it("ปิดเฉพาะรายการที่ยืนยันใน transaction โดย audit ไม่เก็บรหัสบัตรหรือ QR", async () => {
  mocks.checkout.mockResolvedValue(31);
  const response = await POST(request({ serial, visitId: 31 }));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ visitId: 31 });
  expect(mocks.audited).toHaveBeenCalledWith({
    actorStaffId: 7, branchId: 10, entityId: 31, entityType: "ACCESS_VISIT", action: "ACCESS_VISIT_CHECKED_OUT",
  }, expect.any(Function));
  expect(mocks.checkout).toHaveBeenCalledWith("tx", 10, 31, serial);
  expect(mocks.find).not.toHaveBeenCalled();
});

it.each([{}, { serial: " " }, { serial: "C".repeat(21) }, { serial: serial + "x" },
  { serial, visitId: 0 }, { serial, visitId: 1.5 }, { serial, visitId: "31" }, { serial, branchId: 22 },
])("ปฏิเสธข้อมูลนอกสัญญาก่อนค้นหาหรือแก้ไข: %j", async body => {
  expect((await POST(request(body))).status).toBe(400);
  expect(mocks.find).not.toHaveBeenCalled();
  expect(mocks.audited).not.toHaveBeenCalled();
});

it("ปฏิเสธ JSON ที่เสียเป็นข้อผิดพลาดของคำขอ", async () => {
  const response = await POST(new Request(origin, { method: "POST", headers: { origin }, body: "{" }));
  expect(response.status).toBe(400);
  expect(mocks.audited).not.toHaveBeenCalled();
});

it("ปฏิเสธ origin อื่นก่อนโหลดสาขาหรือสิทธิ์", async () => {
  expect((await POST(request({ serial, visitId: 31 }, "https://other.example"))).status).toBe(403);
  expect(mocks.branch).not.toHaveBeenCalled();
  expect(mocks.permission).not.toHaveBeenCalled();
});

it.each([{ serial }, { serial, visitId: 31 }])("ผู้ไม่มีสิทธิ์ดูไม่ได้และปิดรายการไม่ได้", async body => {
  mocks.permission.mockRejectedValue(new AuthorizationError("ไม่มีสิทธิ์", 403));
  expect((await POST(request(body))).status).toBe(403);
  expect(mocks.find).not.toHaveBeenCalled();
  expect(mocks.audited).not.toHaveBeenCalled();
});

it.each([404, 409] as const)("คงสถานะข้อผิดพลาดจากกฎการออก: %i", async status => {
  mocks.checkout.mockRejectedValue(new AccessVisitError(status));
  expect((await POST(request({ serial, visitId: 31 }))).status).toBe(status);
});

it("ไม่ส่งรายละเอียดภายในหรือ credential กลับเมื่อฐานข้อมูลล้มเหลว", async () => {
  mocks.find.mockRejectedValue(new Error("query parameters: " + serial));
  const response = await POST(request({ serial }));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain(serial);
});
