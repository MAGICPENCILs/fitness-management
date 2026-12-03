# Fitness Pro

ระบบบริหารฟิตเนสแบบหลายสาขา ครอบคลุมสมาชิก แพ็กเกจ การชำระเงิน การเข้าใช้บริการ อุปกรณ์ คลาส PT บัญชี CRM/loyalty, PDPA, บัญชีพนักงาน RBAC และ Audit log

## เทคโนโลยี

- Next.js 16 (App Router + Turbopack; ดูเวอร์ชันที่ล็อกไว้ใน `package.json`), React 19 และ TypeScript
- Tailwind CSS 4 และ Radix UI
- MySQL, Drizzle ORM และ Argon2
- Session cookie ที่ลงลายเซ็น, rate limit และ RBAC ฝั่ง server

## เริ่มใช้งานสำหรับ Development

ต้องใช้ Node.js 20.19 ขึ้นไปและ MySQL ที่เข้าถึงได้ จากนั้นคัดลอก `.env.example` เป็น `.env` และแทน placeholder ด้วยค่าของ environment นั้น

```powershell
npm install
npm run dev
```

เปิด [http://localhost:3005](http://localhost:3005) พอร์ต development และ production ของโปรเจกต์คือ `3005`

## Environment สำคัญ

- `DATABASE_URL` ต้องชี้ฐานข้อมูล MySQL เป้าหมายที่ตรวจสอบแล้ว
- `APP_ORIGIN` ต้องตรงกับ origin ที่ผู้ใช้เปิดจริง
- `AUTH_SESSION_SECRET` และ `AUTH_FINGERPRINT_SECRET` ต้องเป็นค่าสุ่มคนละค่าและยาวอย่างน้อย 32 bytes
- `AUTH_TOTP_ENCRYPTION_KEY` ต้องเป็น base64 ของ key สุ่ม 32 bytes และต้องเก็บใน secret manager เพื่อถอด TOTP secret ของพนักงาน
- ใช้ `TRUST_PROXY=true` เฉพาะเมื่อ deploy หลัง reverse proxy ที่เชื่อถือได้
- `ENABLE_DEV_STAFF_SWITCHER` ต้องเป็น `false` นอก development ที่ตั้งใจเปิดใช้

ห้าม commit `.env`, รหัสผ่าน, token, dump ฐานข้อมูล หรือไฟล์ที่มีข้อมูลส่วนบุคคล

พนักงานเปิด Authenticator 2FA และบันทึก recovery codes ได้จากเมนูบัญชีใน sidebar ส่วนหน้า Workforce ให้ผู้มีสิทธิ์จัดการเวลา เงินเดือนฐาน commission และอนุมัติ payroll แบบ manual โดยยอด payroll ยังไม่รวมภาษีและประกันสังคม

## Database และ Owner เริ่มต้น

ยืนยันฐานข้อมูลเป้าหมายก่อน apply migration ฐานที่ใช้งานอยู่ให้ข้าม baseline เสมอ สำหรับฐานใหม่ที่ยังว่าง ให้ทำ [ขั้นตอนตั้งต้นฐานใหม่](docs/operations/production-deployment.md#fresh-mysql-database) ก่อน เพราะ migration `0000` เริ่มจากแก้ตารางเดิม ไม่ได้สร้าง schema จากศูนย์

```powershell
npx drizzle-kit migrate
```

Bootstrap `OWNER001` จาก secure shell เท่านั้น โดยส่ง `BOOTSTRAP_OWNER_PASSWORD` ให้ process ชั่วคราวแล้วล้างค่าหลังจบ:

```powershell
npm run auth:bootstrap-owner
```

คำสั่งจะปฏิเสธรหัสผ่านที่อ่อนและไม่พิมพ์รหัสผ่านหรือ hash ลง log

## Backup และ Restore สำหรับผู้ดูแลระบบ

ติดตั้ง MySQL client ที่มี `mysqldump` และ `mysql` จากนั้นกำหนด `BACKUP_ENCRYPTION_KEY` เป็น base64 ของ key สุ่ม 32 bytes ซึ่งเก็บใน secret manager แยกจากไฟล์ backup ห้าม commit หรือส่ง key คู่กับ backup

สร้าง dump ที่เข้ารหัส AES-256-GCM พร้อม SHA-256 manifest:

```powershell
npm run db:backup
```

ระบบเขียนไฟล์ลง `BACKUP_DIRECTORY` (ค่าเริ่มต้น `backups`) ให้คัดลอกทั้ง `.sql.enc` และ `.manifest.json` ไปยังพื้นที่ offsite ที่จำกัดสิทธิ์

ตรวจ checksum, manifest และถอดรหัสแบบ dry-run โดยไม่แตะฐานข้อมูล:

```powershell
npm run db:restore -- --backup "backups/<file>.sql.enc" --manifest "backups/<file>.sql.enc.manifest.json"
```

Restore จริงทำได้เฉพาะฐานข้อมูลชื่อเดียวกับ manifest และต้องเปิด flag ชั่วคราวพร้อมพิมพ์คำยืนยันตรงตัว:

```powershell
try {
  $env:BACKUP_RESTORE_ENABLED = "true"
  npm run db:restore -- --backup "backups/<file>.sql.enc" --manifest "backups/<file>.sql.enc.manifest.json" --execute --confirm "RESTORE <database>"
} finally {
  Remove-Item Env:BACKUP_RESTORE_ENABLED -ErrorAction SilentlyContinue
}
```

ควรทดสอบ restore กับฐานข้อมูลที่แยกจาก production ตาม runbook ก่อนใช้ในเหตุฉุกเฉิน และเก็บ key/dump ตามนโยบาย PDPA ขององค์กร

## Notification Providers

ระบบปิดการส่งออกภายนอกเป็นค่าเริ่มต้น (`NOTIFICATION_PROVIDER_MODE=disabled`) ใช้ `simulate` เพื่อทดสอบ state โดยไม่ส่งข้อมูลจริง และใช้ `live` เฉพาะเมื่อกำหนด secret ผ่าน environment/secret manager ครบแล้ว

- SMS ใช้ HTTPS webhook และ bearer token
- LINE Settings ใช้ `PROVIDER_CONFIG_ENCRYPTION_KEY` (base64 ของคีย์สุ่ม 32 bytes แยกจากคีย์อื่น) จาก secret manager นอกฐานข้อมูล Owner เท่านั้นที่บันทึก Destination/Bot ID, Channel Secret และ Access Token ได้ โดยค่า secret อ่านกลับไม่ได้และการบันทึกไม่เปิดส่ง LINE
- ระบบเดิมใช้ LINE env ได้เฉพาะก่อนมีแถวใน DB การบันทึกครั้งแรกต้องใส่ destination และเลือกแทนที่หรือล้าง secret ทั้งสองอย่างชัดเจน ระบบไม่คัดลอกจาก env หลังตรวจสอบ cutover แล้วให้ถอด LINE env ทั้งหมด ดู [แนวทาง cutover/rollback และดูแล key](docs/operations/production-deployment.md#line-provider-settings)
- LINE OA มี lifecycle ผูก/ยกเลิกบัญชีแล้ว: staff สร้างคำสั่งครั้งเดียวในหน้าสมาชิก ให้สมาชิกส่งไป OA เอง และรับยืนยันผ่าน signed webhook; ไม่รับ/แสดง LINE User ID ในฟอร์ม และถอน SERVICE_PRIVACY/ทำข้อมูลนิรนามจะล้าง link/challenge
- การส่ง LINE ยังปิดทุก gate: generation บังคับ `enableLine=false`, ไม่สร้าง LINE channel/recipient, settings/UI ไม่ให้เปิด และ health เป็น `UNAVAILABLE` แม้มี token/link แล้ว; dispatcher revalidate current link/member/consent และปิดคิวถาวรหลัง unlink/ถอน SERVICE_PRIVACY แล้ว ส่วน MARKETING ปิดเฉพาะ INACTIVITY และเก็บ operational EXPIRY_REMINDER/link; การให้ consent/เชื่อมใหม่ไม่คืนคิวเก่า และ anonymization ปิดคิวที่ยังไม่ส่งทุก channel พร้อมล้าง PII โดยคง SENT history
- ระบบอนุญาตส่งเมื่ออ่านฐานข้อมูลครั้งสุดท้ายแล้วพบว่า claim ยังใช้ได้ หากถอนสิทธิ์หลังจุดนี้ ข้อความยังอาจถูกส่งแม้ provider ยังไม่ถูกเรียกตอนถอนสิทธิ์ ผลส่งที่กลับมาภายหลังจะไม่คืนสถานะคิวที่ยกเลิก และไม่ได้รับประกัน exactly-once: lost acknowledgement/lease retry ยังอาจส่งซ้ำ ต้องผ่าน real-MySQL isolation/deadlock/uniqueness/locking concurrency และ sandbox/provider/HTTPS webhook/signature/redelivery/block/live-push acceptance ภายนอกก่อนเปิดใช้งาน ห้ามถือ unit tests/build เป็นหลักฐานรับรองเหล่านี้
- อีเมลรองรับ SMTP implicit TLS เท่านั้น (`NOTIFICATION_SMTP_SECURE=true`) เพื่อไม่ส่ง credential ผ่าน connection ที่ไม่เข้ารหัส
- ผู้ดูแลตรวจสถานะ ส่งคิว และ retry เฉพาะ error ที่แก้ได้จากหน้า “ตั้งค่า → การแจ้งเตือน” โดยหน้าเว็บจะไม่แสดง URL, token, username หรือ password

ก่อนเปิด `live` ให้ทดสอบด้วยบัญชี sandbox ของ provider และตรวจ consent การตลาดของสมาชิก ห้ามใส่ secret ลง Git หรือ log

## Access Hardware

`ACCESS_HARDWARE_MODE` มีค่า `disabled` (ค่าเริ่มต้น), `simulate` และ `webhook` เมื่อใช้ webhook ต้องเป็น HTTPS และกำหนด token ผ่าน secret manager ระบบจะ commit ผลตรวจสิทธิ์กับ access log ก่อนขอเปิดประตู และจะแสดง “ประตูยังไม่เปิด” หาก controller ไม่ตอบหรือไม่ยืนยัน `opened=true` ห้ามใช้ simulator กับประตูจริง

## ตรวจคุณภาพก่อนส่งงาน

```powershell
npm ci
npm test -- --no-file-parallelism --maxWorkers=1
npx tsc --noEmit
npm run lint
npx drizzle-kit check
npm run build
```

การ deploy production ต้องทำตาม [Production deployment runbook](./docs/operations/production-deployment.md) รวม backup ของฐานข้อมูลและไฟล์ uploads ก่อน migration

สถานะและขอบเขตงานถัดไปอยู่ใน [Fitness Plan.md](./Fitness%20Plan.md) ส่วนแผนส่งมอบ Integrated MVP อยู่ใน `docs/superpowers/plans/`
