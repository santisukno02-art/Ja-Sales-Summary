# Ja Sales Summary

เว็บรายงานยอดขายรายวัน ธีมสีชมพู รองรับมือถือและคอมพิวเตอร์
หน้าเว็บอยู่บน **Vercel** และเก็บข้อมูลใน **Google Sheets** ผ่าน **Google Apps Script**

```
หน้าเว็บ (Vercel) → API บน Vercel (ตรวจรหัส Admin) → Apps Script Web app → Google Sheet
```

ไม่ต้องสร้าง Google Cloud Project หรือ Service Account

## โครงสร้าง

- `src/` หน้า Dashboard และกราฟ Chart.js
- `api/[action].js` API ฝั่งเซิร์ฟเวอร์: ตรวจรหัส Admin แล้วส่งคำขอไปยัง Apps Script
- `apps-script/Code.gs` โค้ดสำหรับวางใน Apps Script ของ Google Sheet (ไฟล์นี้ใช้อ้างอิง ไม่ได้รันบน Vercel)
- `vercel.json` ตั้งค่าฟังก์ชัน Vercel

## 1. ตั้งค่า Google Sheet + Apps Script

1. สร้าง Google Sheet ใหม่ → **ส่วนขยาย → Apps Script**
2. วางเนื้อหา `apps-script/Code.gs` แทนโค้ดเดิม แล้วกดบันทึก
3. เลือกฟังก์ชัน `setupSalesSheets` → **เรียกใช้** → ยอมรับสิทธิ์ (ระบบจะสร้างแท็บ `Sales_Data` และ `Edit_History`)
4. **การตั้งค่าโครงการ (⚙️) → พร็อพเพอร์ตี้ของสคริปต์** เพิ่ม `API_SECRET` = ข้อความสุ่มยาวๆ แล้วกดบันทึก
5. **การทำให้ใช้งานได้ → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป**
   - ดำเนินการในฐานะ: **ฉัน**
   - ผู้ที่มีสิทธิ์เข้าถึง: **ทุกคน** (ข้อมูลยังปลอดภัยเพราะต้องมี API_SECRET)
6. คัดลอก URL ที่ลงท้ายด้วย `/exec`

## 2. ตั้งค่า Vercel

Project Settings → Environment Variables เพิ่ม 4 ค่า:

| Key | Value |
|---|---|
| `APPS_SCRIPT_URL` | URL `/exec` จากขั้นที่ 1 |
| `API_SECRET` | ค่าเดียวกับใน Apps Script ทุกตัวอักษร |
| `ADMIN_PASSWORD` | รหัสที่ใช้กดปุ่ม "อัปเดตข้อมูล" บนเว็บ |
| `SESSION_SECRET` | ข้อความสุ่มยาว 32 ตัวขึ้นไป |

แล้ว Deploy (ถ้าแก้ค่าภายหลัง ต้อง **Redeploy** ถึงจะมีผล)

## การเปลี่ยนรหัส

- **รหัส Admin (ที่ใช้บนเว็บ):** แก้ `ADMIN_PASSWORD` ใน Vercel → Redeploy
- **API_SECRET:** แก้ทั้งใน Apps Script (พร็อพเพอร์ตี้ของสคริปต์) และใน Vercel ให้ตรงกัน → Redeploy Vercel (Apps Script ไม่ต้อง Deploy ใหม่)
- **SESSION_SECRET:** แก้ใน Vercel → Redeploy (ทุกคนที่ล็อกอินอยู่จะหลุดออก)

## แก้โค้ด Apps Script ภายหลัง

แก้โค้ดแล้วต้อง **การทำให้ใช้งานได้ → จัดการการทำให้ใช้งานได้ → ✏️ แก้ไข → เวอร์ชัน: เวอร์ชันใหม่ → ทำให้ใช้งานได้** URL จะยังเหมือนเดิม
(ถ้ากด "การทำให้ใช้งานได้รายการใหม่" จะได้ URL ใหม่ ต้องไปแก้ `APPS_SCRIPT_URL` ใน Vercel ด้วย)

## ทดสอบในเครื่อง

```bash
npm install
npm run dev:vercel
```
สร้างไฟล์ `.env` จาก `.env.example` ก่อน (ห้าม commit ไฟล์ `.env`)

## รูปแบบ Google Sheets

- `Sales_Data`: `date | month | sales | bills | updated_at`
- `Edit_History`: `history_id | timestamp | date | action | old_sales | new_sales | old_bills | new_bills | editor`

แก้ข้อมูลในชีตด้วยมือได้ วันที่ใช้รูปแบบ `YYYY-MM-DD`

## ความปลอดภัย

- ผู้เข้าชมทั่วไปดู Dashboard ได้โดยไม่ต้องล็อกอิน; เพิ่ม/แก้ข้อมูลและดูประวัติต้องล็อกอิน Admin (อายุ 30 นาที)
- ใส่รหัส Admin ผิด 5 ครั้งจาก IP เดียวกันจะถูกล็อก 15 นาที (นับในหน่วยความจำของ Vercel จึงรีเซ็ตได้ ควรตั้งรหัสยาวและเดายาก)
- Apps Script รับคำขอเฉพาะที่มี `API_SECRET` ถูกต้อง และบันทึกทีละรายการ (LockService) กันข้อมูลซ้ำ
- ห้ามอัปโหลด `.env` หรือรหัสใดๆ ขึ้น GitHub
- สำรอง Google Sheet เป็นระยะ
