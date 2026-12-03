import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), branch: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/auth/session-service", () => ({
  requireFullSession: mocks.session, SessionAuthenticationError: class extends Error { status = 401; },
}));
vi.mock("@/lib/staff-service", () => ({ AuthorizationError: class extends Error {} }));
vi.mock("@/lib/branch-service", () => ({ getCurrentBranchId: mocks.branch }));
vi.mock("@/lib/dashboard-data", () => ({ getBranchOccupancy: mocks.count }));

import { SessionAuthenticationError } from "@/lib/auth/session-service";
import { GET } from "./route";

beforeEach(() => { vi.resetAllMocks(); mocks.branch.mockResolvedValue(17); });

it("คืนเฉพาะสาขาปัจจุบันกับจำนวนที่ยืนยันเข้า และไม่อนุญาต cache", async () => {
  mocks.count.mockResolvedValue(0);
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ branchId: 17, count: 0 });
  expect(mocks.count).toHaveBeenCalledWith(17);
});

it("ปฏิเสธก่อนอ่านสาขาหรือจำนวนเมื่อไม่มี FULL session", async () => {
  mocks.session.mockRejectedValue(new SessionAuthenticationError("ต้องเข้าสู่ระบบ", 401, "EXPIRED"));
  expect((await GET()).status).toBe(401);
  expect(mocks.branch).not.toHaveBeenCalled();
  expect(mocks.count).not.toHaveBeenCalled();
});

it("ไม่ส่งจำนวนศูนย์หรือข้อความฐานข้อมูลกลับเมื่อคำนวณไม่ได้", async () => {
  mocks.count.mockRejectedValue(new Error("private query"));
  const response = await GET();
  expect(response.status).toBe(500);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ error: expect.not.stringContaining("private query") });
});
