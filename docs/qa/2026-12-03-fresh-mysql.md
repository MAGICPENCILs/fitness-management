# Fresh MySQL installation QA — 2026-12-03

- เป้าหมาย: Oracle MySQL Community 8.3.0 แยกจาก Wamp service เดิม ใช้ `127.0.0.1:33306` และ data directory ชั่วคราว ไม่โหลด `.env` หรือข้อมูลสมาชิกจริง
- สร้าง baseline จาก schema ที่ Git `f300a7b` ก่อนเริ่ม journal ตรวจว่า DDL ตรงกับผลที่ตัวสร้าง schema อ่านได้ และ apply ลงฐานว่างสำเร็จ (7 ตาราง ไม่ใช่ seed ข้อมูล)
- Drizzle mysql2 migrator รันไฟล์เดิม `0000`–`0023` สำเร็จ จบด้วย exit 0 และพบ 24 แถวใน `__drizzle_migrations`; `drizzle-kit check` ผ่าน
- Read-only postflight พบ `equipment`, `line_provider_settings`, `access_settings`, `access_scan_points` และคอลัมน์ `access_logs.daily_use_date`, `scan_point_id`, `checked_in_at`, `checked_out_at`

หลักฐานนี้ยืนยันเส้นทางติดตั้งใหม่และการสร้าง schema ที่ตรวจข้างต้น ไม่ได้ยืนยัน checksum รายแถว, migrate ซ้ำ, upgrade จากข้อมูลเดิม, authenticated browser, concurrency, backup/restore หรือฮาร์ดแวร์ การตรวจรับ staging และ production ยังใช้ขั้นตอนใน [คู่มือติดตั้ง](../operations/production-deployment.md#fresh-mysql-database)
