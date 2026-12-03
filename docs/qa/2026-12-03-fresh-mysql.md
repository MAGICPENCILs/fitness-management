# Fresh MySQL installation QA — 2026-12-03

- เป้าหมาย: Oracle MySQL Community 8.3.0 แยกจาก Wamp service เดิม ใช้ `127.0.0.1:33306` และ data directory ชั่วคราว ไม่โหลด `.env` หรือข้อมูลสมาชิกจริง
- สร้าง baseline จาก schema ที่ Git `f300a7b` ก่อนเริ่ม journal ตรวจว่า DDL ตรงกับผลที่ตัวสร้าง schema อ่านได้ และ apply ลงฐานว่างสำเร็จ (7 ตาราง ไม่ใช่ seed ข้อมูล)
- Drizzle mysql2 migrator รันไฟล์เดิม `0000`–`0023` สำเร็จ จบด้วย exit 0 และพบ 24 แถวใน `__drizzle_migrations`; `drizzle-kit check` ผ่าน
- Read-only postflight พบ `equipment`, `line_provider_settings`, `access_settings`, `access_scan_points` และคอลัมน์ `access_logs.daily_use_date`, `scan_point_id`, `checked_in_at`, `checked_out_at`

## Extended QA on a separate fresh database

- ยืนยัน hash และ timestamp ของ journal ครบทั้ง 24 รายการตรงกับไฟล์ migration, รัน migrator ซ้ำแล้ว journal ไม่เปลี่ยน และเทียบชื่อครบ 52 ตารางกับ snapshot `0023`
- ใช้ transaction สองตัวที่เริ่มงานพร้อมกันบน MySQL คนละ connection: สแกน DAILY ด้วยบัตรเดิมได้ APPROVED และ REJECTED อย่างละหนึ่ง (ใช้สิทธิ์หนึ่งครั้ง), ยืนยันเข้าแข่งกันและ checkout แข่งกับ manager correction ได้สำเร็จอย่างละหนึ่งพร้อมคู่แข่งได้ 409 ไม่ใช่ deadlock
- เรียกบริการจริงเพื่อยืนยันว่า audit wrapper rollback การยืนยันเข้าและเก็บเฉพาะ FAILED audit, คำขอออกเดิมไม่ปิด visit ใหม่, สาขาอื่นถูกปฏิเสธ และ QR ที่ถูก revoke หลังค้นหาไม่สามารถปิด visit ได้ ตรวจ audit ของการแก้รายการค้างและยอด Occupancy ที่อ่านหลัง commit ด้วย
- HTTP smoke ผ่าน Next.js ที่ `127.0.0.1:3005` กับ fixture เท่านั้น: readiness และ Login ใช้งานได้, หน้า Access โดยไม่ล็อกอิน redirect, Owner เปิด Access/Equipment, Counter ถูกปฏิเสธจากการแก้รายการค้าง, สแกน/ยืนยันเข้าแล้ว Occupancy เพิ่ม, แก้รายการออกแล้วลด, และ session ที่ logout ใช้ API ต่อไม่ได้ ปิด hardware และการส่งแจ้งเตือนตลอดการทดสอบ

HTTP smoke ส่ง cookie จาก client ทดสอบโดยตรง ไม่ใช่ authenticated browser test จึงไม่ยืนยันพฤติกรรม Secure cookie ในเบราว์เซอร์, หน้าจอ, accessibility หรืออาการ login ที่เคยเกิดเป็นบางครั้ง ยังไม่ได้ทดสอบ upgrade จากข้อมูลเดิม, backup/restore, provider จริง หรือฮาร์ดแวร์ การตรวจรับ staging และ production ยังใช้ขั้นตอนใน [คู่มือติดตั้ง](../operations/production-deployment.md#fresh-mysql-database)
