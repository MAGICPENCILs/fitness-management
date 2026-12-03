import { sql } from "drizzle-orm";
import { check, date, index, int, mysqlEnum, mysqlTable, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import { members } from "./members";
import { branches } from "./branches";
import { accessScanPoints } from "./access-scan-points";

export const accessLogs = mysqlTable("access_logs", {
  id:        int("id").autoincrement().primaryKey(),
  branchId:  int("branch_id").notNull().default(1).references(() => branches.id),
  memberId:  int("member_id").references(() => members.id),
  serial:    varchar("serial", { length: 20 }),
  result:    mysqlEnum("result", ["APPROVED", "REJECTED"]).notNull(),
  reason:    varchar("reason", { length: 255 }),
  scannedAt: timestamp("scanned_at").defaultNow(),
  dailyUseDate: date("daily_use_date", { mode: "string" }),
  // null หมายถึงประวัติเดิมหรือเครื่อง legacy ที่ไม่ได้ระบุจุด ห้ามเดาตำแหน่งย้อนหลัง
  scanPointId: int("scan_point_id").references(() => accessScanPoints.id),
  // ผล APPROVED ไม่เท่ากับการเดินผ่าน จึงไม่เติมค่าการเข้า–ออกให้ประวัติเดิม
  checkedInAt: timestamp("checked_in_at"),
  checkedOutAt: timestamp("checked_out_at"),
}, table => [
  uniqueIndex("access_logs_member_daily_use_unique").on(table.memberId, table.dailyUseDate),
  index("access_logs_branch_open_visit_idx").on(table.branchId, table.checkedOutAt, table.checkedInAt),
  check("access_logs_confirmed_entry_check", sql`\`checked_in_at\` is null or \`result\` = 'APPROVED'`),
  check("access_logs_checkout_order_check", sql`\`checked_out_at\` is null or (\`checked_in_at\` is not null and \`checked_out_at\` >= \`checked_in_at\`)`),
]);

export type AccessLog = typeof accessLogs.$inferSelect;
export type NewAccessLog = typeof accessLogs.$inferInsert;
