import "dotenv/config";
import { google } from "googleapis";
import crypto from "node:crypto";

const id = process.env.GOOGLE_SHEET_ID;
const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g,"\n");
if (!id || !email || !key) {
  console.error("Set GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY first.");
  process.exit(1);
}
const auth = new google.auth.JWT({email,key,scopes:["https://www.googleapis.com/auth/spreadsheets"]});
const api = google.sheets({version:"v4",auth});
const meta = await api.spreadsheets.get({spreadsheetId:id});
const existing = new Set((meta.data.sheets||[]).map(s=>s.properties.title));
const requests = ["Sales_Data","Edit_History"].filter(n=>!existing.has(n)).map(title=>({addSheet:{properties:{title}}}));
if (requests.length) await api.spreadsheets.batchUpdate({spreadsheetId:id,requestBody:{requests}});
const headers = [
  {range:"Sales_Data!A1:E1",values:[["date","month","sales","bills","updated_at"]]},
  {range:"Edit_History!A1:I1",values:[["history_id","timestamp","date","action","old_sales","new_sales","old_bills","new_bills","editor"]]}
];
for (const item of headers) {
  const current = await api.spreadsheets.values.get({spreadsheetId:id,range:item.range});
  if (!current.data.values?.length) await api.spreadsheets.values.update({spreadsheetId:id,range:item.range,valueInputOption:"RAW",requestBody:{values:item.values}});
}
const sales = await api.spreadsheets.values.get({spreadsheetId:id,range:"Sales_Data!A2:E"});
if (!sales.data.values?.length) {
  const seed = [
    ["2026-12-01","2026-12",59063,109],["2026-12-02","2026-12",61625,95],
    ["2026-12-03","2026-12",65698,109],["2026-12-04","2026-12",59762,113],
    ["2026-12-05","2026-12",68347,116],["2026-12-06","2026-12",64417,92],
    ["2026-12-07","2026-12",82062,108],["2026-12-08","2026-12",35694,77],
    ["2026-12-09","2026-12",50749,94]
  ].map(row=>[...row,new Date().toISOString()]);
  await api.spreadsheets.values.append({spreadsheetId:id,range:"Sales_Data!A:E",valueInputOption:"RAW",insertDataOption:"INSERT_ROWS",requestBody:{values:seed}});
  console.log("Inserted starter data for 1–9 December 2026.");
} else console.log("Sales_Data already contains data; starter rows were not added.");
console.log("Google Sheets tabs and headers are ready.");
