// Vercel API: checks the Admin password, then forwards reads/writes to the
// Google Apps Script web app that owns the Google Sheet.
import crypto from "node:crypto";

const SESSION_MINUTES = 30;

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

// Calls the Apps Script web app. Returns [httpStatus, body].
// Apps Script normally answers in ~2s but now and then hangs, so reads get a
// short time limit and one retry; saves get one long attempt (a retry could write twice).
async function sheet(action, params = {}) {
  const url = process.env.APPS_SCRIPT_URL, secret = process.env.API_SECRET;
  if (!url || !secret) return [500, {error:"ยังตั้งค่า APPS_SCRIPT_URL หรือ API_SECRET ใน Vercel ไม่ครบ"}];
  const isRead = action !== "save";
  const attempts = isRead ? 3 : 1;
  let r;
  for (let i = 1; i <= attempts; i++) {
    try {
      r = await fetch(url, {
        method: "POST",
        headers: {"Content-Type":"text/plain;charset=utf-8"},
        body: JSON.stringify({...params, action, secret}),
        redirect: "follow",
        signal: AbortSignal.timeout(isRead ? 7000 : 25000)
      });
      if (r.ok || i === attempts) break;
    } catch (err) {
      if (i === attempts) throw err;
    }
  }
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); }
  catch { return [502, {error:"Apps Script ไม่ได้ตอบกลับเป็น JSON — ตรวจว่า Deploy เป็น Web app และตั้ง Who has access เป็น Anyone แล้ว"}]; }
  if (data.error) {
    if (data.status === 401) return [500, {error:"API_SECRET ใน Vercel ไม่ตรงกับใน Apps Script"}];
    return [data.status || 500, {error:data.error}];
  }
  return [200, data];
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

    if (path === "month" && method === "GET") {
      const month = String(req.query.month || "");
      if (!validMonth(month)) return json(res,400,{error:"รูปแบบเดือนต้องเป็น YYYY-MM"});
      const [status, body] = await sheet("month", {month});
      if (status === 200) {
        // Let Vercel's CDN serve this month for 20s, and keep serving the last good copy
        // (while refreshing in the background) for up to 10 minutes, so a slow Apps Script
        // reply rarely reaches a visitor. After a save the page adds ?_=time to skip the cache.
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "public, s-maxage=20, stale-while-revalidate=600");
        return res.status(200).json(body);
      }
      return json(res,status,body);
    }

    if (path === "sales" && method === "POST") {
      if (!verifyToken(req)) return json(res,401,{error:"เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"});
      const {date,sales,bills} = req.body || {};
      if (!validDate(date)) return json(res,400,{error:"วันที่ไม่ถูกต้อง"});
      if (typeof sales !== "number" || !Number.isFinite(sales) || sales < 0) return json(res,400,{error:"ยอดขายต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป"});
      if (!Number.isInteger(bills) || bills < 0) return json(res,400,{error:"จำนวนบิลต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป"});
      const [status, body] = await sheet("save", {date,sales,bills});
      return json(res,status,body);
    }

    if (path === "history" && method === "GET") {
      if (!verifyToken(req)) return json(res,401,{error:"ไม่มีสิทธิ์ดูประวัติ หรือเซสชันหมดอายุ"});
      const month = String(req.query.month || "");
      if (!validMonth(month)) return json(res,400,{error:"รูปแบบเดือนต้องเป็น YYYY-MM"});
      const [status, body] = await sheet("history", {month});
      return json(res,status,body);
    }
    return json(res,404,{error:"ไม่พบ API ที่เรียก"});
  } catch (err) {
    console.error(err);
    const msg = err?.name === "TimeoutError" ? "Apps Script ตอบช้าเกินไป กรุณาลองใหม่" : (err.message || "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์");
    return json(res,500,{error:msg});
  }
}
export default async function handler(req,res) { return route(req,res); }
