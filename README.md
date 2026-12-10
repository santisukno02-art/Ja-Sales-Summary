# Ja Sales Summary

เว็บรายงานยอดขายรายวัน ธีมสีชมพู รองรับมือถือและคอมพิวเตอร์ ใช้ Vite + Vercel Functions + Google Sheets

## โครงสร้าง

- `src/` หน้า Dashboard และกราฟ Chart.js
- `api/[action].js` API ฝั่งเซิร์ฟเวอร์สำหรับอ่าน/เขียน Google Sheets และตรวจสิทธิ์ Admin
- `scripts/setup-sheets.mjs` สร้างแท็บและหัวตาราง พร้อมใส่ข้อมูลตั้งต้น 1–9 ธ.ค. 2569 เมื่อชีตยังว่าง
- `vercel.json` ตั้งค่าฟังก์ชัน Vercel

## 1. เตรียม Google Sheets และ Service Account

1. สร้าง Google Spreadsheet ใหม่
2. ไปที่ Google Cloud Console และสร้าง Project
3. เปิดใช้งาน **Google Sheets API**
4. สร้าง Service Account และสร้าง Key แบบ JSON
5. คัดลอกอีเมล Service Account แล้วแชร์ Google Sheet ให้เป็นสิทธิ์ **Editor**
6. คัดลอก Spreadsheet ID จาก URL: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`

เก็บไฟล์ JSON ของ Service Account ไว้เป็นความลับ ห้ามอัปโหลดขึ้น GitHub

## 2. ตั้งค่า Environment Variables

สร้างไฟล์ `.env` ในเครื่องโดยอ้างอิง `.env.example` และใส่ค่า:

- `GOOGLE_SHEET_ID`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY` (นำค่า `private_key` จาก JSON มาใส่ โดยคงรูปแบบ `\n`)
- `ADMIN_PASSWORD`
- `SESSION_SECRET` (สุ่มข้อความยาวอย่างน้อย 32 ตัวอักษร)

ห้าม commit `.env` หรือ Service Account JSON ขึ้น GitHub

## 3. ติดตั้งและเตรียมชีต

```bash
npm install
npm run setup:sheets
npm run dev:vercel
```

เปิด URL ที่ Vercel CLI แจ้ง (โดยปกติ `http://localhost:3000`) เพื่อทดสอบทั้งหน้าเว็บและ API ในเครื่อง

สคริปต์ setup จะสร้างแท็บ `Sales_Data` และ `Edit_History` พร้อมหัวตาราง ถ้า `Sales_Data` ยังว่างจะใส่ข้อมูลตัวอย่าง 1–9 ธันวาคม 2569 ให้โดยอัตโนมัติ

หากต้องการดูเฉพาะหน้าตาเว็บโดยไม่เรียก API สามารถใช้ `npm run dev` ได้ แต่การทดสอบเชื่อม Google Sheets ให้ใช้ `npm run dev:vercel`

## 4. อัปโหลด GitHub

1. สร้าง Repository ใหม่บน GitHub
2. อัปโหลดไฟล์โปรเจกต์ทั้งหมด ยกเว้น `.env` และไฟล์ credential
3. ตรวจสอบว่า `.gitignore` ทำงาน และไม่มี private key อยู่ใน commit

## 5. Deploy บน Vercel

1. เข้า Vercel แล้วเลือก **Add New → Project**
2. Import Repository จาก GitHub
3. Framework เลือก Vite (หรือให้ Vercel ตรวจจับอัตโนมัติ)
4. เพิ่ม Environment Variables ทั้ง 5 รายการใน Project Settings → Environment Variables
5. กด Deploy

เมื่อแก้ Environment Variables ต้อง Redeploy เพื่อให้มีผล

## 6. รูปแบบ Google Sheets

### Sales_Data
`date | month | sales | bills | updated_at`

### Edit_History
`history_id | timestamp | date | action | old_sales | new_sales | old_bills | new_bills | editor`

รูปแบบวันที่ใช้ `YYYY-MM-DD` และเดือน `YYYY-MM`

## สิ่งที่ควรรู้ด้านความปลอดภัย

- ผู้เข้าชมทั่วไปอ่าน Dashboard ได้โดยไม่ต้องล็อกอิน
- การเพิ่ม/แก้ไขข้อมูลและการดูประวัติ ต้องใช้ Admin token ที่เซิร์ฟเวอร์ตรวจสอบ
- รหัสผ่านและ Google credentials อยู่ใน Vercel Environment Variables ไม่อยู่ในหน้าเว็บ
- Token มีอายุ 30 นาที หลังหมดอายุต้องเข้าสู่ระบบใหม่
- `noindex,nofollow` เป็นเพียงคำขอไม่ให้ Search Engine จัดทำดัชนี ไม่ใช่ระบบป้องกันการเข้าถึง
- ใส่รหัส Admin ผิด 5 ครั้งจาก IP เดียวกัน จะถูกล็อก 15 นาที (เก็บในหน่วยความจำของ Vercel จึงรีเซ็ตเมื่อ Vercel เปิด instance ใหม่ ช่วยชะลอการเดารหัสได้ แต่ไม่ใช่การป้องกันถาวร ควรตั้งรหัสที่ยาวและเดายาก)
- Google Sheets ไม่ใช่ฐานข้อมูลธุรกรรมเต็มรูปแบบ ไม่ควรให้หลายคนบันทึกพร้อมกัน
- แก้ข้อมูลในชีตด้วยมือได้: ระบบอ่านค่าดิบของเซลล์ ตัวเลขที่จัดรูปแบบ (เช่น 59,063) และวันที่ที่ Google Sheets แปลงเป็นวันที่อัตโนมัติจะยังอ่านได้ถูกต้อง
- ควรสำรองข้อมูล Google Sheet เป็นประจำ

## หมายเหตุ

- เดือนที่ไม่มีข้อมูลจะแสดงเครื่องหมาย `—` ไม่ใช่ 0
- ยอดเฉลี่ยต่อวันคำนวณเฉพาะวันที่มีข้อมูล
- ยอดขายเป็นกราฟแท่งแนวตั้ง ส่วนจำนวนบิลเป็นกราฟเส้น
- บนมือถือกราฟเรียงแนวตั้งและตารางเลื่อนแนวนอนได้
