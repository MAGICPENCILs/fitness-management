# SMS/SMTP settings implementation plan

> **For agentic workers:** ใช้ superpowers:subagent-driven-development หรือ superpowers:executing-plans และ TDD; แยก sandbox acceptance ออกจาก automated tests

**Goal:** ให้ Owner จัดการค่าการส่ง SMS/SMTP ใน Settings โดยไม่เปิดการส่งจากฟอร์ม

**Architecture:** เก็บ revision และค่าที่เข้ารหัสรายช่องทาง ใช้ operator allowlist สำหรับปลายทาง และให้ delivery worker เลือกเฉพาะ config ของช่องทางนั้น

**Tech Stack:** Next.js, Drizzle/MySQL, Node TLS และ Vitest

**Spec:** [SMS/SMTP provider settings](../specs/2026-12-03-sms-smtp-settings-design.md)

- [ ] **Storage + policy:** เพิ่ม schema รายช่องทางและ migration ต่อจาก `0023`; ใช้ crypto primitive เดิมโดยเพิ่ม namespace ที่ไม่เปลี่ยน ciphertext contract ของ LINE ทดสอบ known legacy LINE, missing/wrong key, สลับ field, ปลายทางไม่ตรง allowlist, clear ที่ไม่ fallback และ revision stale
- [ ] **Owner settings:** เพิ่ม route settings สำหรับ SMS/SMTP และการ์ดใน Settings → แจ้งเตือน แสดงเฉพาะสถานะ credential กับปลายทางที่ operator อนุญาต ทดสอบ Counter/Manager ถูกปฏิเสธ, cross-origin, ปลายทางใหม่ต้องระบุ replace/clear, audit ไม่มี credential, และ UI ไม่เรียก provider
- [ ] **Delivery / health:** ต่อ resolver ใน `lib/notification-engine.ts` ก่อน claim fence เดิม, ปรับ `lib/notifications/providers/config.ts` ให้รายงาน config ไม่เรียกเครือข่าย, `delivery.ts` ห้ามตาม redirect ของ SMS, คง implicit TLS/SNI และปิด socket เมื่อ handshake/response ผิดปกติใน `smtp.ts` ทดสอบ legacy fallback, DB/crypto error, cleared token, SMTP auth ไม่ครบ, disabled/simulate, response หลุด/ยาวเกิน และการถอน consent ก่อนส่ง
- [ ] **Acceptance:** full suite, TypeScript, lint, Drizzle และ build; คู่มือระบุ rollout แบบ disabled, ตรวจคิวก่อนเปิด, rollback ที่ไม่เปิด fallback เก่า, ตรวจ network allowlist ในระบบจริง และขั้นทดสอบ sandbox credential ภายนอกโดยไม่ใช้ข้อมูลสมาชิกจริง
