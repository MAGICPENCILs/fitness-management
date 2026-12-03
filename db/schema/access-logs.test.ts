import { getTableConfig, MySqlDialect } from "drizzle-orm/mysql-core";
import { describe, expect, it } from "vitest";
import { accessLogs } from "@/db/schema";

describe("access logs schema", () => {
  it("ไม่นับประวัติเดิมเป็นการเข้า และเตรียม index แยกการนับเฉพาะสาขา", () => {
    const config = getTableConfig(accessLogs);
    expect(accessLogs.checkedInAt.notNull).toBe(false);
    expect(accessLogs.checkedInAt.hasDefault).toBe(false);
    expect(accessLogs.checkedOutAt.notNull).toBe(false);
    expect(accessLogs.checkedOutAt.hasDefault).toBe(false);
    expect(config.indexes.find(index => index.config.name === "access_logs_branch_open_visit_idx")?.config.columns)
      .toEqual([accessLogs.branchId, accessLogs.checkedOutAt, accessLogs.checkedInAt]);
    const checks = config.checks.map(({ value }) => new MySqlDialect().sqlToQuery(value).sql);
    expect(checks).toContain("`checked_out_at` is null or (`checked_in_at` is not null and `checked_out_at` >= `checked_in_at`)");
  });
  it("บังคับสิทธิ์ DAILY ให้ใช้ได้ครั้งเดียวต่อสมาชิกและวันไทย", () => {
    const config = getTableConfig(accessLogs);
    const dailyUseIndex = config.indexes.find(index => index.config.name === "access_logs_member_daily_use_unique");

    expect(accessLogs.dailyUseDate.notNull).toBe(false);
    expect(dailyUseIndex?.config.unique).toBe(true);
    expect(dailyUseIndex?.config.columns).toEqual([accessLogs.memberId, accessLogs.dailyUseDate]);
  });
});
