# SMS/SMTP provider settings

เป้าหมายตามคำขอเดิม: Owner ใส่ค่า SMS/อีเมลผ่านหน้า Settings ได้โดยไม่ต้องแก้ `.env` ทุกครั้ง ไม่เปิดการส่งจริงจากฟอร์มและไม่เปลี่ยนกฎความยินยอมเดิม

## ทางเลือกและขอบเขต

- คง `.env` ทั้งหมด: ควบคุมปลายทางได้ แต่ไม่ตอบโจทย์การตั้งค่าและหมุน credential จากหน้าเว็บ
- ให้กรอกปลายทางใดก็ได้: ไม่เลือก เพราะการบันทึกค่าจะเพิ่มเส้นทางให้ worker ติดต่อระบบที่ไม่อยู่ในขอบเขตที่ operator อนุญาต
- เลือก: Settings เก็บค่ารายช่องทางเป็นแหล่งหลักและเลือกได้เฉพาะปลายทางที่ operator อนุญาต ให้ deploy ควบคุม master key, egress policy และ `NOTIFICATION_PROVIDER_MODE`; ไม่มี test-send, ไม่ import secret เก่า และไม่เปิด queue อัตโนมัติ

## สัญญา

- Owner ที่ผ่าน `provider.credentials.manage` เท่านั้น; write ต้องตรวจ trusted origin, schema แบบ strict และ revision ของช่องทางเอง บันทึกค่ากับ audit ใน transaction เดียวกัน audit ระบุแค่ชนิด provider, ผล และ revision ไม่มี host, ผู้รับหรือ plaintext
- SMS ใช้ HTTPS URL ที่ตรงกับปลายทางที่อนุญาตทั้ง URL ไม่ตาม redirect ไม่รับ URL ที่มี userinfo, query หรือ fragment; SMTP ใช้คู่ host/port ที่อนุญาต, implicit TLS, ตรวจ certificate และ SNI ไม่มีตัวเลือกปิดการตรวจ
- Credentials เป็น write-only เข้ารหัส AES-GCM ด้วย AAD แยกตาม namespace/field และไม่แก้ AAD เดิมของ LINE; การเปลี่ยนปลายทางต้องระบุการแทนที่หรือล้าง credential ห้ามส่งค่าเดิมให้ปลายทางใหม่
- เฉพาะกรณีอ่านฐานสำเร็จและไม่มีแถวของช่องทางนั้นจึง fallback ค่าเดิมใน `.env`; เมื่อมีแถวแล้ว การล้างค่า, ค่าเก่าไม่ผ่าน allowlist หรือ DB/key ผิดต้องปิดช่องทาง ไม่ fallback แบบบางส่วน
- Health เป็นการตรวจ config เท่านั้น ไม่แตะ provider; SMTP credential แบบไม่ครบคู่ไม่พร้อมส่งจริง Worker resolve เฉพาะช่องทางที่เกี่ยวข้องก่อนตรวจ claim fence ครั้งสุดท้าย โดยคงการตรวจความยินยอมและ cancellation เดิม
- SMTP เก็บ username/password เป็นคู่เข้ารหัส (ไม่มีทั้งคู่ได้เฉพาะ relay ที่ operator อนุญาต) และ From ต้องเป็น mailbox เดียว; ก่อนเปิดจริงต้องปิด socket เมื่อ TLS ล้มเหลว/หมดเวลา และจำกัดขนาดคำตอบ/จัดการการตัดการเชื่อมต่อระหว่างอ่าน SMTP
- ตรวจรับด้วย synthetic inputs และ network probes ที่ mock หมด เริ่ม rollout ในโหมด disabled และตรวจคิวก่อนเปิด live เพราะ worker รอบถัดไปในโหมด live อาจใช้ค่าที่เพิ่มทันทีแม้ฟอร์มไม่ได้สั่งส่ง การล้างค่าไม่หยุดงานที่เริ่มส่งแล้ว; รับรอง sandbox provider และ TLS/egress จริงแยกต่างหาก
