import Chart from "chart.js/auto";
import "./style.css";

const app = document.querySelector("#app");
const fmt = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
const money = n => `${fmt.format(n)} บาท`;
const monthNames = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
let selectedMonth = "2026-12";
let records = [];
let adminToken = "";
let salesChart, billsChart;

const icon = (name) => ({
  sales: "↗", bills: "▤", average: "✦", ticket: "♡"
}[name] || "•");

function monthLabel(value) {
  const [y,m] = value.split("-").map(Number);
  return `${monthNames[m-1]} ${y+543}`;
}
function dateLabel(date) {
  const [y,m,d] = date.split("-").map(Number);
  return `${d} ${monthNames[m-1]} ${y+543}`;
}
function dayCount(month) {
  const [y,m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}
function monthMove(delta) {
  const [y,m] = selectedMonth.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  selectedMonth = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
  loadMonth();
}
function totals() {
  const valid = records.filter(r => r.sales !== null);
  const sales = valid.reduce((s,r) => s + Number(r.sales || 0), 0);
  const bills = valid.reduce((s,r) => s + Number(r.bills || 0), 0);
  return { sales, bills, avgDay: valid.length ? sales / valid.length : 0, avgBill: bills ? sales / bills : 0, days: valid.length };
}
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

function renderShell() {
  app.innerHTML = `
    <div class="page">
      <header class="hero">
        <div class="hero-top">
          <div class="brand-mark">✿</div>
          <div><div class="brand">Ja Sales Summary</div><div class="subtitle">DAILY SALES REPORT</div></div>
          <div class="hero-spark">✦</div>
        </div>
        <div class="hero-bottom">
          <span class="live-dot"></span> ภาพรวมรายงานยอดขาย
          <span class="updated" id="updatedAt">กำลังโหลดข้อมูล...</span>
        </div>
      </header>

      <main>
        <section class="month-control">
          <button class="round-btn" id="prevMonth" aria-label="เดือนก่อน">‹</button>
          <div class="month-pill"><span>▦</span><strong id="monthLabel">${monthLabel(selectedMonth)}</strong></div>
          <button class="round-btn" id="nextMonth" aria-label="เดือนถัดไป">›</button>
        </section>

        <section class="kpis">
          <article class="kpi kpi-sales"><div class="kpi-icon">${icon("sales")}</div><div><div class="kpi-label">ยอดขายรวม</div><div class="kpi-value" id="totalSales">—</div><div class="kpi-unit">บาท</div></div><span class="kpi-decoration">↗</span></article>
          <article class="kpi kpi-bills"><div class="kpi-icon">${icon("bills")}</div><div><div class="kpi-label">จำนวนบิลรวม</div><div class="kpi-value" id="totalBills">—</div><div class="kpi-unit">บิล</div></div><span class="kpi-decoration">▤</span></article>
          <article class="kpi kpi-average"><div class="kpi-icon">${icon("average")}</div><div><div class="kpi-label">ยอดเฉลี่ยต่อวัน</div><div class="kpi-value" id="avgDay">—</div><div class="kpi-unit">บาท</div></div><span class="kpi-decoration">✧</span></article>
          <article class="kpi kpi-ticket"><div class="kpi-icon">${icon("ticket")}</div><div><div class="kpi-label">เฉลี่ยต่อบิล</div><div class="kpi-value" id="avgBill">—</div><div class="kpi-unit">บาท/บิล</div></div><span class="kpi-decoration">♡</span></article>
        </section>

        <section class="charts">
          <article class="panel chart-panel">
            <div class="panel-heading pink-heading"><span class="heading-icon">▥</span><div><h2>ยอดขายรายวัน</h2><p>DAILY SALES • บาท</p></div></div>
            <div class="chart-wrap"><canvas id="salesChart" aria-label="กราฟแท่งยอดขายรายวัน"></canvas></div>
          </article>
          <article class="panel chart-panel">
            <div class="panel-heading purple-heading"><span class="heading-icon">⌁</span><div><h2>จำนวนบิลรายวัน</h2><p>DAILY BILLS • บิล</p></div></div>
            <div class="chart-wrap"><canvas id="billsChart" aria-label="กราฟเส้นจำนวนบิลรายวัน"></canvas></div>
          </article>
        </section>

        <section class="panel table-panel">
          <div class="table-heading"><div><h2>สรุปข้อมูลรายวัน</h2><p id="tableMonth">ประจำเดือน</p></div><button id="historyBtn" class="soft-btn hidden">◷ ประวัติการแก้ไข</button></div>
          <div class="table-scroll"><table><thead><tr><th>วันที่</th><th>ยอดขาย (บาท)</th><th>จำนวนบิล</th><th>สถานะ</th></tr></thead><tbody id="dailyRows"></tbody><tfoot id="dailyFoot"></tfoot></table></div>
        </section>

        <section class="bottom-actions">
          <button class="update-btn" id="updateBtn">✎ <span>อัปเดตข้อมูล</span></button>
          <span class="foot-note">♡ Sales Smart • Grow Together</span>
        </section>
      </main>
      <footer>Made with <span>♥</span> for better sales insights</footer>
    </div>
    <div class="toast" id="toast" role="status"></div>
    <div class="modal-backdrop hidden" id="modalBackdrop">
      <section class="modal" id="modalContent"></section>
    </div>`;
  document.querySelector("#prevMonth").onclick = () => monthMove(-1);
  document.querySelector("#nextMonth").onclick = () => monthMove(1);
  document.querySelector("#updateBtn").onclick = () => adminToken ? showSalesForm() : showLogin();
  document.querySelector("#historyBtn").onclick = showHistory;
}

function showToast(message, error=false) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.className = `toast show ${error ? "error" : ""}`;
  setTimeout(() => el.classList.remove("show"), 3200);
}
function openModal(html) {
  const back = document.querySelector("#modalBackdrop");
  document.querySelector("#modalContent").innerHTML = html;
  back.classList.remove("hidden");
  back.onclick = e => { if (e.target === back) back.classList.add("hidden"); };
}
function closeModal() { document.querySelector("#modalBackdrop").classList.add("hidden"); }

function showLogin() {
  openModal(`<div class="modal-top"><span class="modal-icon">🔐</span><button class="close-btn" id="closeModal">×</button></div>
    <h2>สำหรับผู้ดูแลระบบ</h2><p class="muted">กรอกรหัสผ่านเพื่อเพิ่มหรือแก้ไขข้อมูลยอดขาย</p>
    <form id="loginForm"><label>รหัสผ่าน Admin</label><input id="adminPassword" type="password" autocomplete="current-password" required placeholder="กรอกรหัสผ่าน"><button class="primary-btn" type="submit">เข้าสู่ระบบ</button></form>`);
  document.querySelector("#closeModal").onclick = closeModal;
  document.querySelector("#loginForm").onsubmit = async e => {
    e.preventDefault();
    const btn = e.currentTarget.querySelector("button");
    btn.disabled = true; btn.textContent = "กำลังตรวจสอบ...";
    try {
      const data = await api("/api/login", { method:"POST", body: JSON.stringify({ password: document.querySelector("#adminPassword").value }) });
      adminToken = data.token;
      closeModal();
      document.querySelector("#historyBtn").classList.remove("hidden");
      showToast("เข้าสู่ระบบผู้ดูแลสำเร็จ");
      showSalesForm();
    } catch(err) { showToast(err.message, true); btn.disabled = false; btn.textContent = "เข้าสู่ระบบ"; }
  };
}
function showSalesForm() {
  const days = dayCount(selectedMonth);
  const opts = Array.from({length:days},(_,i)=> {
    const d = `${selectedMonth}-${String(i+1).padStart(2,"0")}`;
    return `<option value="${d}">${i+1} ${monthNames[Number(selectedMonth.slice(5))-1]} ${Number(selectedMonth.slice(0,4))+543}</option>`;
  }).join("");
  openModal(`<div class="modal-top"><span class="modal-icon">✏️</span><button class="close-btn" id="closeModal">×</button></div>
    <h2>อัปเดตข้อมูลยอดขาย</h2><p class="muted">เลือกวันที่และกรอกยอดขายกับจำนวนบิล</p>
    <form id="salesForm"><label>วันที่</label><select id="saleDate">${opts}</select>
    <label>ยอดขาย (บาท)</label><input id="saleAmount" type="number" min="0" step="0.01" required placeholder="เช่น 59063">
    <label>จำนวนบิล</label><input id="billAmount" type="number" min="0" step="1" required placeholder="เช่น 109">
    <button class="primary-btn" type="submit">ตรวจสอบและบันทึก</button></form>`);
  document.querySelector("#closeModal").onclick = closeModal;
  const dateInput = document.querySelector("#saleDate");
  const salesInput = document.querySelector("#saleAmount");
  const billsInput = document.querySelector("#billAmount");
  dateInput.onchange = () => {
    const existing = records.find(r => r.date === dateInput.value);
    salesInput.value = existing?.sales ?? "";
    billsInput.value = existing?.bills ?? "";
  };
  dateInput.dispatchEvent(new Event("change"));
  document.querySelector("#salesForm").onsubmit = async e => {
    e.preventDefault();
    const payload = { date: dateInput.value, sales: Number(salesInput.value), bills: Number(billsInput.value) };
    if (!Number.isFinite(payload.sales) || payload.sales < 0 || !Number.isInteger(payload.bills) || payload.bills < 0) return showToast("กรุณาตรวจสอบตัวเลขให้ถูกต้อง", true);
    const old = records.find(r => r.date === payload.date);
    const confirmHtml = `<div class="modal-top"><span class="modal-icon">💗</span><button class="close-btn" id="cancelConfirm">×</button></div><h2>ยืนยันการบันทึก?</h2><div class="confirm-box"><div>${dateLabel(payload.date)}</div><strong>${money(payload.sales)}</strong><span>${fmt.format(payload.bills)} บิล</span>${old ? "<small>รายการวันนี้มีอยู่แล้ว ระบบจะปรับปรุงข้อมูลเดิม</small>" : "<small>ระบบจะเพิ่มรายการใหม่</small>"}</div><button class="primary-btn" id="confirmSave">ยืนยันบันทึก</button>`;
    openModal(confirmHtml);
    document.querySelector("#cancelConfirm").onclick = showSalesForm;
    document.querySelector("#confirmSave").onclick = async () => {
      const btn = document.querySelector("#confirmSave"); btn.disabled = true; btn.textContent = "กำลังบันทึก...";
      try {
        await api("/api/sales", { method:"POST", headers: { "Authorization": `Bearer ${adminToken}` }, body: JSON.stringify(payload) });
        closeModal(); showToast("บันทึกข้อมูลเรียบร้อย"); await loadMonth(true);
      } catch(err) { showToast(err.message, true); if (err.status === 401) { adminToken = ""; document.querySelector("#historyBtn").classList.add("hidden"); } btn.disabled = false; btn.textContent = "ยืนยันบันทึก"; }
    };
  };
}
async function showHistory() {
  try {
    const data = await api(`/api/history?month=${selectedMonth}`, { headers: { "Authorization": `Bearer ${adminToken}` } });
    const rows = data.history.length ? data.history.map(h => `<tr><td>${escapeHtml(h.timestamp)}</td><td>${escapeHtml(h.date)}</td><td>${escapeHtml(h.action)}</td><td>${h.old_sales == null ? "—" : fmt.format(h.old_sales)}</td><td>${fmt.format(h.new_sales)}</td><td>${h.old_bills == null ? "—" : fmt.format(h.old_bills)}</td><td>${fmt.format(h.new_bills)}</td></tr>`).join("") : `<tr><td colspan="7" class="empty">ยังไม่มีประวัติการแก้ไข</td></tr>`;
    openModal(`<div class="modal-top"><span class="modal-icon">🕘</span><button class="close-btn" id="closeModal">×</button></div><h2>ประวัติการแก้ไข</h2><p class="muted">${monthLabel(selectedMonth)}</p><div class="history-scroll"><table class="history-table"><thead><tr><th>เวลา</th><th>วันที่ข้อมูล</th><th>รายการ</th><th>ยอดเดิม</th><th>ยอดใหม่</th><th>บิลเดิม</th><th>บิลใหม่</th></tr></thead><tbody>${rows}</tbody></table></div>`);
    document.querySelector("#closeModal").onclick = closeModal;
  } catch(err) { showToast(err.message, true); if (err.status === 401) { adminToken=""; document.querySelector("#historyBtn").classList.add("hidden"); } }
}

async function api(url, options={}) {
  const response = await fetch(url, { ...options, headers: { "Content-Type":"application/json", ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const err = new Error(data.error || "เกิดข้อผิดพลาด"); err.status=response.status; throw err; }
  return data;
}

function renderTable() {
  const t = totals();
  const map = new Map(records.map(r => [r.date, r]));
  const days = dayCount(selectedMonth);
  let rows = "";
  for (let i=1;i<=days;i++) {
    const date = `${selectedMonth}-${String(i).padStart(2,"0")}`;
    const r = map.get(date);
    rows += `<tr><td>${i} ${monthNames[Number(selectedMonth.slice(5))-1]}</td><td class="numeric">${r ? fmt.format(r.sales) : "—"}</td><td class="numeric">${r ? fmt.format(r.bills) : "—"}</td><td><span class="status ${r ? "done" : "pending"}">${r ? "● บันทึกแล้ว" : "รอข้อมูล"}</span></td></tr>`;
  }
  document.querySelector("#dailyRows").innerHTML = rows;
  document.querySelector("#dailyFoot").innerHTML = `<tr><th>รวม</th><th class="numeric">${fmt.format(t.sales)}</th><th class="numeric">${fmt.format(t.bills)}</th><th>${t.days} วันที่มีข้อมูล</th></tr>`;
}
function renderCharts() {
  const days = dayCount(selectedMonth);
  const map = new Map(records.map(r => [Number(r.date.slice(-2)), r]));
  const labels = Array.from({length:days},(_,i)=>String(i+1));
  const salesValues = labels.map((_,i)=>map.get(i+1)?.sales ?? null);
  const billsValues = labels.map((_,i)=>map.get(i+1)?.bills ?? null);
  const common = { responsive:true, maintainAspectRatio:false, interaction:{mode:"index",intersect:false}, plugins:{legend:{display:false}, tooltip:{enabled:true, backgroundColor:"#3b1830", padding:12, titleFont:{family:"Kanit",size:13}, bodyFont:{family:"Kanit",size:13}, callbacks:{title:items => items.length ? `${items[0].label} ${monthNames[Number(selectedMonth.slice(5))-1]} ${Number(selectedMonth.slice(0,4))+543}` : ""}}}, scales:{x:{grid:{display:false},ticks:{font:{family:"Kanit",size:10},maxTicksLimit:16}},y:{beginAtZero:true,grid:{color:"#f5dce9"},ticks:{font:{family:"Kanit",size:10},callback:v=>fmt.format(v)}}}};
  if (salesChart) salesChart.destroy();
  if (billsChart) billsChart.destroy();
  salesChart = new Chart(document.querySelector("#salesChart"), { type:"bar", data:{labels,datasets:[{data:salesValues, backgroundColor:labels.map((_,i)=>salesValues[i]===null?"#f8e5ef":(i===Math.max(0, salesValues.findLastIndex(v=>v!==null))?"#db2777":"#f472b6")), borderRadius:7, borderSkipped:false, maxBarThickness:22}]}, options:{...common, plugins:{...common.plugins,tooltip:{...common.plugins.tooltip,callbacks:{...common.plugins.tooltip.callbacks,label:c=>`ยอดขาย: ${fmt.format(c.raw)} บาท`,afterBody:items=>{const r=map.get(Number(items[0]?.label));return r ? `จำนวนบิล: ${fmt.format(r.bills)} บิล` : "";}}}}, scales:{...common.scales,y:{...common.scales.y,ticks:{...common.scales.y.ticks,callback:v=>`${Math.round(v/1000)}K`}}}}});
  billsChart = new Chart(document.querySelector("#billsChart"), {type:"line",data:{labels,datasets:[{data:billsValues,borderColor:"#a855f7",backgroundColor:"rgba(192,132,252,.16)",pointBackgroundColor:"#a855f7",pointBorderColor:"#fff",pointBorderWidth:2,pointRadius:4,pointHoverRadius:7,borderWidth:3,tension:.35,spanGaps:false,fill:true}]},options:{...common,plugins:{...common.plugins,tooltip:{...common.plugins.tooltip,callbacks:{...common.plugins.tooltip.callbacks,label:c=>`จำนวนบิล: ${fmt.format(c.raw)} บิล`,afterBody:items=>{const r=map.get(Number(items[0]?.label));return r ? `ยอดขาย: ${fmt.format(r.sales)} บาท` : "";}}}}}});
}
let loadSeq = 0;
let loadAbort = null;
async function loadMonth(fresh = false) {
  // Each load gets a number; a reply that arrives after the user already moved
  // to another month is ignored, so the screen never mixes two months.
  // The previous month's request is cancelled, and clicking through several
  // months quickly only fetches the month the user stops on.
  const seq = ++loadSeq;
  const month = selectedMonth;
  if (loadAbort) loadAbort.abort();
  loadAbort = new AbortController();
  const signal = loadAbort.signal;
  document.querySelector("#monthLabel").textContent = monthLabel(month);
  document.querySelector("#tableMonth").textContent = `ประจำเดือน${monthLabel(month)}`;
  document.querySelector("#updatedAt").textContent = "กำลังโหลดข้อมูล...";
  for (const id of ["#totalSales","#totalBills","#avgDay","#avgBill"]) document.querySelector(id).textContent = "…";
  await new Promise(r => setTimeout(r, 300));
  if (seq !== loadSeq) return;
  try {
    const data = await api(`/api/month?month=${month}${fresh ? `&_=${Date.now()}` : ""}`, { signal });
    if (seq !== loadSeq) return;
    records = data.records || [];
    const t = totals();
    document.querySelector("#totalSales").textContent = fmt.format(t.sales);
    document.querySelector("#totalBills").textContent = fmt.format(t.bills);
    document.querySelector("#avgDay").textContent = fmt.format(t.avgDay);
    document.querySelector("#avgBill").textContent = fmt.format(t.avgBill);
    document.querySelector("#updatedAt").textContent = `อัปเดตล่าสุด ${data.updatedAt ? new Date(data.updatedAt).toLocaleString("th-TH") : "—"}`;
    renderTable(); renderCharts();
  } catch(err) {
    if (seq !== loadSeq) return;
    showToast(`โหลดข้อมูลไม่สำเร็จ: ${err.message}`, true);
    document.querySelector("#updatedAt").textContent = "ยังเชื่อมต่อฐานข้อมูลไม่ได้";
  }
}

renderShell();
loadMonth();
