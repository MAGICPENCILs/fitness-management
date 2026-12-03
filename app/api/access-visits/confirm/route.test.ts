import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ permission: vi.fn(), confirm: vi.fn(), audited: vi.fn() }));
vi.mock("@/lib/branch-service", () => ({ getCurrentBranchId: async () => 10 }));
vi.mock("@/lib/staff-service", () => ({ requirePermission: mocks.permission, AuthorizationError: class extends Error {} }));
vi.mock("@/lib/audit-service", () => ({ runAuditedMutation: mocks.audited }));
vi.mock("@/lib/access-visit-service", () => ({
  confirmAccessVisit: mocks.confirm,
  AccessVisitError: class extends Error { constructor(public status: number) { super("ไม่สามารถยืนยันการเข้าได้"); } },
}));

import { POST } from "./route";

/** จำลองคำขอยืนยันของพนักงานโดยไม่แตะฐานหรืออุปกรณ์ */
function request(body: unknown, origin = "https://fitness.example") {
  return new Request("https://fitness.example/api/access-visits/confirm", { method: "POST", headers: { origin }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("APP_ORIGIN", "https://fitness.example");
  mocks.permission.mockResolvedValue({ staffId: 7 });
  mocks.confirm.mockResolvedValue(31);
  mocks.audited.mockImplementation((_, run) => run("tx"));
});
afterEach(() => vi.unstubAllEnvs());

it("ยืนยัน exact scan ID ในสาขาจาก session พร้อม audit", async () => {
  const response = await POST(request({ scanId: 31 }));
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ visitId: 31 });
  expect(mocks.permission).toHaveBeenCalledWith("access.manage", 10, expect.anything());
  expect(mocks.audited).toHaveBeenCalledWith(expect.objectContaining({ branchId: 10, actorStaffId: 7, entityId: 31 }), expect.any(Function));
  expect(mocks.confirm).toHaveBeenCalledWith("tx", 10, 31);
});

it.each([{ scanId: 0 }, { scanId: "31" }, { scanId: 31, branchId: 20 }])("ปฏิเสธ input ที่ไม่ใช่ scan ID ที่ถูกต้อง: %j", async body => {
  expect((await POST(request(body))).status).toBe(400);
  expect(mocks.confirm).not.toHaveBeenCalled();
});

it("ปฏิเสธ origin อื่นก่อนตรวจ session หรือบันทึก", async () => {
  expect((await POST(request({ scanId: 31 }, "https://other.example"))).status).toBe(403);
  expect(mocks.permission).not.toHaveBeenCalled();
  expect(mocks.confirm).not.toHaveBeenCalled();
});
