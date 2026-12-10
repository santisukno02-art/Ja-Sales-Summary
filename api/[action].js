import { google } from "googleapis";
import crypto from "node:crypto";

const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID;
const SESSION_MINUTES = 30;
const DATA_HEADERS = ["date", "month", "sales", "bills", "updated_at"];
const HISTORY_HEADERS = ["history_id", "timestamp", "date", "action", "old_sales", "new_sales", "old_bills", "new_bills", "editor"];

function json(res, status, body) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}
function validMonth(v) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(v || ""); }
function validDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || "")) return false;
  const d = new Date(`${v}T12:00:00+07:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === v;
}
function nowIso() { return new Date().toISOString(); }
function timingSafeEqualString(a,b) {
  const aa = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return aa.length === bb.length && crypto.timingSafeEqual(aa,bb);
}
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", process.env.SESSION_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verifyToken(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token || !process.env.SESSION_SECRET) return false;
  const [body,sig] = token.split(".");
  if (!body || !sig) return false;
  const expected = crypto.createHmac("sha256", process.env.SESSION_SECRET).update(body).digest("base64url");
  if (!timingSafeEqualString(sig,expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(body,"base64url").toString());
    return data.exp > Date.now() && data.role === "admin";
  } catch { return false; }
}
async function sheets() {
  if (!SPREADSHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY) {
    throw new Error("ยังตั้งค่า Google Sheets Environment Variables ไม่ครบ");
  }
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g,"\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });
  return google.sheets({version:"v4",auth});
}
async function ensureHeaders(api) {
  const meta = await api.spreadsheets.get({ spreadsheetId:SPREADSHEET_ID });
  const names = (meta.data.sheets || []).map(s=>s.properties.title);
  for (const name of ["Sales_Data","Edit_History"]) {
    if (!names.includes(name)) {
      await api.spreadsheets.batchUpdate({spreadsheetId:SPREADSHEET_ID,requestBody:{requests:[{addSheet:{properties:{title:name}}}]}});
    }
  }
  const ranges = ["Sales_Data!A1:E1","Edit_History!A1:I1"];
  const got = await api.spreadsheets.values.batchGet({spreadsheetId:SPREADSHEET_ID,ranges});
  const v = got.data.valueRanges || [];
  if (!v[0]?.values?.length) await api.spreadsheets.values.update({spreadsheetId:SPREADSHEET_ID,range:ranges[0],valueInputOption:"RAW",requestBody:{values:[DATA_HEADERS]}});
  if (!v[1]?.values?.length) await api.spreadsheets.values.update({spreadsheetId:SPREADSHEET_ID,range:ranges[1],valueInputOption:"RAW",requestBody:{values:[HISTORY_HEADERS]}});
}
// Read raw cell values so numbers typed/formatted in the sheet (e.g. "59,063") still parse,
// and dates typed by hand in the sheet (stored as serial numbers) still match YYYY-MM-DD.
const RAW_READ = {valueRenderOption:"UNFORMATTED_VALUE",dateTimeRenderOption:"SERIAL_NUMBER"};
function cellDate(v) {
  if (typeof v === "number") return new Date(Date.UTC(1899,11,30) + Math.round(v)*86400000).toISOString().slice(0,10);
  return String(v ?? "").trim();
}
function cellNum(v) { return v === "" || v == null ? null : Number(v); }
async function readSales(api) {
  const r = await api.spreadsheets.values.get({spreadsheetId:SPREADSHEET_ID,range:"Sales_Data!A2:E",...RAW_READ});
  return (r.data.values || []).map((row,i)=>{
    const date = cellDate(row[0]);
    return {rowNumber:i+2,date,month:date.slice(0,7),sales:cellNum(row[2]),bills:cellNum(row[3]),updated_at:String(row[4]||"")};
  });
}

// Best-effort brute-force guard: 5 wrong passwords per IP per 15 minutes.
// Kept in memory, so it resets when Vercel starts a new instance; it slows guessing, it does not stop it.
const failedLogins = new Map();
const MAX_FAILS = 5, LOCK_MS = 15*60*1000;
function clientIp(req) { return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim(); }
function isLocked(ip) {
  const f = failedLogins.get(ip);
  if (f && Date.now() - f.first > LOCK_MS) { failedLogins.delete(ip); return false; }
  return !!f && f.count >= MAX_FAILS;
}
function recordFail(ip) {
  const f = failedLogins.get(ip) || {count:0,first:Date.now()};
  f.count++; failedLogins.set(ip,f);
}

function actionOf(req) {
  const q = req.query?.action;
  if (q) return String(q);
  return new URL(req.url, "http://x").pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
}
async function route(req,res) {
  const path = actionOf(req);
  const method = req.method;
  try {
    // Login needs no Google Sheets access, so handle it before connecting.
    if (path === "login" && method === "POST") {
      if (!process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET) return json(res,500,{error:"ยังไม่ได้ตั้งค่ารหัส Admin หรือ Session Secret"});
      const ip = clientIp(req);
      if (isLocked(ip)) return json(res,429,{error:"ใส่รหัสผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่"});
      const password = String(req.body?.password || "");
      if (!timingSafeEqualString(password,process.env.ADMIN_PASSWORD)) { recordFail(ip); return json(res,401,{error:"รหัสผ่านไม่ถูกต้อง"}); }
      failedLogins.delete(ip);
      const token = sign({role:"admin",exp:Date.now()+SESSION_MINUTES*60*1000});
      return json(res,200,{token,expiresInMinutes:SESSION_MINUTES});
    }

    const api = await sheets();

    if (path === "month" && method === "GET") {
      const month = String(req.query.month || "");
      if (!validMonth(month)) return json(res,400,{error:"รูปแบบเดือนต้องเป็น YYYY-MM"});
      const all = await readSales(api);
      const records = all.filter(r=>r.date.startsWith(month)).map(({rowNumber,...r})=>r);
      const latest = records.map(r=>r.updated_at).filter(Boolean).sort().at(-1) || null;
      return json(res,200,{records,updatedAt:latest});
    }

    if (path === "sales" && method === "POST") {
      if (!verifyToken(req)) return json(res,401,{error:"เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"});
      const {date,sales,bills} = req.body || {};
      if (!validDate(date)) return json(res,400,{error:"วันที่ไม่ถูกต้อง"});
      if (typeof sales !== "number" || !Number.isFinite(sales) || sales < 0) return json(res,400,{error:"ยอดขายต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป"});
      if (!Number.isInteger(bills) || bills < 0) return json(res,400,{error:"จำนวนบิลต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป"});
      await ensureHeaders(api); // only on writes: saves 2 Sheets API calls on every page view
      const all = await readSales(api);
      const existing = all.find(r=>r.date===date);
      const timestamp = nowIso();
      const action = existing ? "UPDATE" : "INSERT";
      const historyRow = [crypto.randomUUID(),timestamp,date,action,existing?.sales ?? "",sales,existing?.bills ?? "",bills,"Admin"];
      await api.spreadsheets.values.append({spreadsheetId:SPREADSHEET_ID,range:"Edit_History!A:I",valueInputOption:"RAW",insertDataOption:"INSERT_ROWS",requestBody:{values:[historyRow]}});
      const values = [[date,date.slice(0,7),sales,bills,timestamp]];
      if (existing) {
        await api.spreadsheets.values.update({spreadsheetId:SPREADSHEET_ID,range:`Sales_Data!A${existing.rowNumber}:E${existing.rowNumber}`,valueInputOption:"RAW",requestBody:{values}});
      } else {
        await api.spreadsheets.values.append({spreadsheetId:SPREADSHEET_ID,range:"Sales_Data!A:E",valueInputOption:"RAW",insertDataOption:"INSERT_ROWS",requestBody:{values}});
      }
      return json(res,200,{ok:true,action});
    }

    if (path === "history" && method === "GET") {
      if (!verifyToken(req)) return json(res,401,{error:"ไม่มีสิทธิ์ดูประวัติ หรือเซสชันหมดอายุ"});
      const month = String(req.query.month || "");
      if (!validMonth(month)) return json(res,400,{error:"รูปแบบเดือนต้องเป็น YYYY-MM"});
      const r = await api.spreadsheets.values.get({spreadsheetId:SPREADSHEET_ID,range:"Edit_History!A2:I",...RAW_READ});
      const history = (r.data.values || []).filter(row=>cellDate(row[2]).startsWith(month)).reverse().map(row=>({
        history_id:row[0],timestamp:row[1],date:cellDate(row[2]),action:row[3],old_sales:cellNum(row[4]),new_sales:cellNum(row[5]),old_bills:cellNum(row[6]),new_bills:cellNum(row[7]),editor:row[8]
      }));
      return json(res,200,{history});
    }
    return json(res,404,{error:"ไม่พบ API ที่เรียก"});
  } catch (err) {
    console.error(err);
    if (/Unable to parse range/i.test(err.message || "")) return json(res,500,{error:"ไม่พบแท็บ Sales_Data หรือ Edit_History ในชีต กรุณารัน npm run setup:sheets"});
    return json(res,500,{error:err.message || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์"});
  }
}
export default async function handler(req,res) { return route(req,res); }
