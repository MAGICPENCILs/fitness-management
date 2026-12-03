import { expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/db", async () => ({ db: (await import("drizzle-orm/mysql-proxy")).drizzle(query) }));
import { getBranchOccupancy } from "./dashboard-data";

it("นับสมาชิกไม่ซ้ำจากรายการที่ยืนยันเข้าและยังไม่ออก เฉพาะสาขานี้โดยไม่นับสมาชิกยกเลิก", async () => {
  query.mockResolvedValue({ rows: [["2"]] });
  expect(await getBranchOccupancy(17)).toBe(2);
  const [statement, params] = query.mock.calls[0];
  expect(statement).toContain("count(distinct `access_logs`.`member_id`)");
  expect(statement).toContain("`members`.`id` = `access_logs`.`member_id`");
  expect(statement).toContain("`access_logs`.`branch_id` = ?");
  expect(statement).toContain("`access_logs`.`checked_in_at` is not null");
  expect(statement).toContain("`access_logs`.`checked_out_at` is null");
  expect(statement).toContain("`members`.`status` <> ?");
  expect(statement).not.toMatch(/scanned_at|payments|group by/);
  expect(params).toEqual([17, "CANCELLED"]);
});
