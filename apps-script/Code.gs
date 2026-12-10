// Ja Sales Summary — Google Sheets data API for the Vercel website.
// Paste this into Extensions → Apps Script of your Google Sheet.
// Only the Vercel server talks to this script; every request must carry API_SECRET.

const DATA_SHEET = 'Sales_Data';
const HISTORY_SHEET = 'Edit_History';
const DATA_HEADERS = ['date', 'month', 'sales', 'bills', 'updated_at'];
const HISTORY_HEADERS = ['history_id', 'timestamp', 'date', 'action', 'old_sales', 'new_sales', 'old_bills', 'new_bills', 'editor'];

// Run once from the editor (choose setupSalesSheets → Run).
function setupSalesSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('กรุณาเปิด Apps Script จากเมนู Extensions ใน Google Sheet');
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  const {data} = ensureSheets_(ss);
  if (data.getLastRow() < 2) {
    const now = new Date().toISOString();
    const rows = [
      ['2026-12-01', '2026-12', 59063, 109], ['2026-12-02', '2026-12', 61625, 95],
      ['2026-12-03', '2026-12', 65698, 109], ['2026-12-04', '2026-12', 59762, 113],
      ['2026-12-05', '2026-12', 68347, 116], ['2026-12-06', '2026-12', 64417, 92],
      ['2026-12-07', '2026-12', 82062, 108], ['2026-12-08', '2026-12', 35694, 77],
      ['2026-12-09', '2026-12', 50749, 94]
    ].map(r => [...r, now]);
    data.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
  if (!PropertiesService.getScriptProperties().getProperty('API_SECRET')) {
    Logger.log('อย่าลืมตั้ง API_SECRET ใน Project Settings → Script Properties');
  }
  return 'ตั้งค่าแท็บ Sales_Data และ Edit_History เรียบร้อย';
}

function ensureSheets_(ss) {
  const data = ss.getSheetByName(DATA_SHEET) || ss.insertSheet(DATA_SHEET);
  const history = ss.getSheetByName(HISTORY_SHEET) || ss.insertSheet(HISTORY_SHEET);
  if (data.getLastRow() === 0) data.getRange(1, 1, 1, DATA_HEADERS.length).setValues([DATA_HEADERS]);
  if (history.getLastRow() === 0) history.getRange(1, 1, 1, HISTORY_HEADERS.length).setValues([HISTORY_HEADERS]);
  // Keep dates as plain text so Sheets does not turn "2026-12-01" into a Date.
  data.getRange('A:B').setNumberFormat('@');
  history.getRange('B:C').setNumberFormat('@');
  return {data, history};
}

function spreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('ยังไม่ได้ตั้งค่าชีต กรุณารัน setupSalesSheets() ก่อน');
  return SpreadsheetApp.openById(id);
}

// Dates typed by hand in the sheet come back as Date objects; normalise to YYYY-MM-DD.
function cellDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(v == null ? '' : v).trim();
}
function cellNum_(v) {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}
function cellText_(v) { return v instanceof Date ? v.toISOString() : String(v == null ? '' : v); }

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return reply_({ok: true, service: 'Ja Sales Summary data API'});
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const secret = PropertiesService.getScriptProperties().getProperty('API_SECRET');
    if (!secret) return reply_({error: 'ยังไม่ได้ตั้งค่า API_SECRET ใน Script Properties', status: 500});
    if (req.secret !== secret) return reply_({error: 'unauthorized', status: 401});
    if (req.action === 'month') return reply_(getMonth_(req.month));
    if (req.action === 'save') return reply_(save_(req));
    if (req.action === 'history') return reply_(getHistory_(req.month));
    return reply_({error: 'unknown action', status: 404});
  } catch (err) {
    return reply_({error: err.message || String(err), status: 500});
  }
}

function getMonth_(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) return {error: 'รูปแบบเดือนต้องเป็น YYYY-MM', status: 400};
  const data = spreadsheet_().getSheetByName(DATA_SHEET);
  if (!data) throw new Error('ไม่พบแท็บ Sales_Data กรุณารัน setupSalesSheets()');
  const rows = data.getLastRow() > 1 ? data.getRange(2, 1, data.getLastRow() - 1, 5).getValues() : [];
  const records = rows.map(r => ({date: cellDate_(r[0]), sales: cellNum_(r[2]), bills: cellNum_(r[3]), updated_at: cellText_(r[4])}))
    .filter(r => r.date.startsWith(month))
    .map(r => ({date: r.date, month: r.date.slice(0, 7), sales: r.sales, bills: r.bills, updated_at: r.updated_at}));
  const updatedAt = records.map(r => r.updated_at).filter(Boolean).sort().pop() || null;
  return {records, updatedAt};
}

function save_(req) {
  const date = String(req.date || '');
  const sales = Number(req.sales);
  const bills = Number(req.bills);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return {error: 'วันที่ไม่ถูกต้อง', status: 400};
  if (!Number.isFinite(sales) || sales < 0) return {error: 'ยอดขายต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป', status: 400};
  if (!Number.isInteger(bills) || bills < 0) return {error: 'จำนวนบิลต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป', status: 400};
  // One writer at a time, so two saves can't create duplicate rows for the same day.
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const {data, history} = ensureSheets_(spreadsheet_());
    const values = data.getLastRow() > 1 ? data.getRange(2, 1, data.getLastRow() - 1, 5).getValues() : [];
    const index = values.findIndex(r => cellDate_(r[0]) === date);
    const old = index >= 0 ? values[index] : null;
    const now = new Date().toISOString();
    const action = old ? 'UPDATE' : 'INSERT';
    history.appendRow([Utilities.getUuid(), now, date, action, old ? cellNum_(old[2]) ?? '' : '', sales, old ? cellNum_(old[3]) ?? '' : '', bills, 'Admin']);
    const row = [date, date.slice(0, 7), sales, bills, now];
    if (old) data.getRange(index + 2, 1, 1, row.length).setValues([row]);
    else data.appendRow(row);
    SpreadsheetApp.flush();
    return {ok: true, action};
  } finally {
    lock.releaseLock();
  }
}

function getHistory_(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) return {error: 'รูปแบบเดือนต้องเป็น YYYY-MM', status: 400};
  const history = spreadsheet_().getSheetByName(HISTORY_SHEET);
  if (!history) return {history: []};
  const rows = history.getLastRow() > 1 ? history.getRange(2, 1, history.getLastRow() - 1, 9).getValues() : [];
  const items = rows.filter(r => cellDate_(r[2]).startsWith(month)).reverse().map(r => ({
    history_id: r[0], timestamp: cellText_(r[1]), date: cellDate_(r[2]), action: r[3],
    old_sales: cellNum_(r[4]), new_sales: cellNum_(r[5]), old_bills: cellNum_(r[6]), new_bills: cellNum_(r[7]), editor: r[8]
  }));
  return {history: items};
}
