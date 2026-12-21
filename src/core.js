"use strict";
// Расчётное ядро: только чистые функции, без экрана и без хранения. Встраивается в программу сборкой и подключается тестами (Node).
// Правила расчёта и их правовое основание — docs/calculation.md. Формат данных — docs/data-format.md.
const VERSION = 2;
const pad = n => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const mdays = (y, m) => new Date(y, m, 0).getDate();
const r2 = x => Math.round(x * 100) / 100;
const hm = s => { const [h, m] = s.split(":").map(Number); return h + m / 60; };
const fmtT = h => { h = ((h % 24) + 24) % 24; let hh = Math.floor(h + 1e-9), mm = Math.round((h - hh) * 60); if (mm === 60) { hh = (hh + 1) % 24; mm = 0; } return `${pad(hh)}:${pad(mm)}`; };
const isTime = s => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function isDate(s) { if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const [y, m, d] = s.split("-").map(Number); return m >= 1 && m <= 12 && d >= 1 && d <= mdays(y, m); }
function addDays(ds, by) { const [y, m, d] = ds.split("-").map(Number); const t = new Date(y, m - 1, d + by); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
const ABS = ["M", "X", "O"];             // отпуск, больничный, без оплаты
const PERIODS = [1, 3, 6, 12];

// ---------- календарь ----------
function dayType(D, ds) {                // P праздник, S день скорби, T перенесённый выходной, W выходной, R рабочий
  const cal = D.cal[ds.slice(0, 4)] || {}, md = ds.slice(5);
  if ((cal.hol || []).includes(md)) return "P"; if ((cal.mourn || []).includes(md)) return "S"; if ((cal.off || []).includes(md)) return "T";
  const [y, m, d] = ds.split("-").map(Number), wd = new Date(y, m - 1, d).getDay(); return wd === 0 || wd === 6 ? "W" : "R";
}
const isHoliday = (D, ds) => { const t = dayType(D, ds); return t === "P" || t === "S"; };
function calNorm(D, ds, week) {          // норма дня: 8 ч, предпраздничный 7 ч; при 36-часовой неделе 7,2 ч без сокращения
  if (dayType(D, ds) !== "R") return 0;
  if (week === 36) return 7.2;
  return isHoliday(D, addDays(ds, 1)) ? 7 : 8;
}
function yearNorm(D, y) { const a = []; for (let m = 1; m <= 12; m++) { let n = 0; for (let d = 1; d <= mdays(y, m); d++) n += calNorm(D, iso(y, m, d), 40); a.push(n); } return a; }

// ---------- ячейка ----------
// Смена в ячейке хранит собственное время (ps, pe, b) — снимок на момент постановки. Изменение смены в настройках прошлые ячейки не трогает.
const makeCell = sh => ({ c: String(sh.code), ps: sh.start, pe: sh.end, b: Number(sh.brk) || 0 });
function work(cell) {                    // {start, end, hours} в часах от полуночи дня смены; null — не работа
  if (!cell || !cell.ps || !cell.pe) return null;
  const start = hm(cell.s || cell.ps); let end = hm(cell.e || cell.pe); if (end <= start) end += 24;
  return { start, end, hours: Math.max(0, r2(end - start - (Number(cell.b) || 0) / 60)) };
}
const cellOf = (D, id, ds) => D.cells[id + "|" + ds];
const workOf = (D, id, ds) => work(cellOf(D, id, ds));
const inStaff = (w, ds) => (!w.hire || ds >= w.hire) && (!w.leave || ds <= w.leave);
const nightOf = wk => Math.max(0, Math.min(wk.end, 30) - Math.max(wk.start, 22)) + Math.max(0, Math.min(wk.end, 6) - wk.start);
function restBefore(D, id, ds, wk) { const p = workOf(D, id, addDays(ds, -1)); return p ? r2(wk.start + 24 - p.end) : null; }
function violations(D, w, ds) {          // [{kind: "rest" | "long" | "minor"}]
  const wk = workOf(D, w.id, ds), out = []; if (!wk) return out;
  if (wk.hours > D.maxDay) out.push({ kind: "long", hours: wk.hours });
  const r = restBefore(D, w.id, ds, wk);
  if (r !== null && r < D.minRest) out.push({ kind: "rest", rest: r, prevEnd: workOf(D, w.id, addDays(ds, -1)).end, start: wk.start });
  if (w.minor && nightOf(wk) > 0) out.push({ kind: "minor", night: r2(nightOf(wk)) });
  return out;
}

// ---------- итоги ----------
const mkey = (y, m) => `${y}-${pad(m)}`;
const isClosed = (D, y, m) => !!(D.frozen && D.frozen[mkey(y, m)]);
function monthStatLive(D, w, y, m) {     // часы, личная норма, ночные, праздничные за месяц — по текущим данным
  let hours = 0, norm = 0, night = 0, hol = 0, days = 0;
  for (let d = 1; d <= mdays(y, m); d++) {
    const ds = iso(y, m, d), c = cellOf(D, w.id, ds);
    if (inStaff(w, ds) && !(c && c.a)) norm += calNorm(D, ds, Number(w.week) || 40);
    const wk = work(c); if (!wk) continue;
    days++; hours += wk.hours; night += nightOf(wk);
    const span = wk.end - wk.start, today = Math.min(wk.end, 24) - wk.start, tomorrow = Math.max(0, wk.end - 24);
    if (span > 0) hol += wk.hours * ((isHoliday(D, ds) ? today : 0) + (isHoliday(D, addDays(ds, 1)) ? tomorrow : 0)) / span;
  }
  return { hours: r2(hours), norm: r2(norm * (Number(w.rate) || 1)), night: r2(night), hol: r2(hol), days };
}
function monthStat(D, w, y, m) {         // закрытый месяц отдаёт зафиксированные итоги: их не меняют ни настройки, ни календарь
  const f = D.frozen && D.frozen[mkey(y, m)];
  return f && f[w.id] ? f[w.id] : monthStatLive(D, w, y, m);
}
function closeMonth(D, y, m) { const f = {}; for (const w of D.staff) f[w.id] = monthStatLive(D, w, y, m); D.frozen[mkey(y, m)] = f; }
function openMonth(D, y, m) { delete D.frozen[mkey(y, m)]; }
function periodMonths(D, m) { const p = Number(D.period) || 3, first = Math.floor((m - 1) / p) * p + 1; return Array.from({ length: p }, (_, i) => first + i); }
function periodStat(D, w, y, m) {        // учётный период, в который входит месяц m
  let hours = 0, norm = 0, holOver = 0;
  for (const mm of periodMonths(D, m)) { const s = monthStat(D, w, y, mm); hours += s.hours; norm += s.norm; holOver += Math.min(s.hol, Math.max(0, s.hours - s.norm)); }
  return { hours: r2(hours), norm: r2(norm), rest: r2(norm - hours), holOver: r2(holOver) };
}
function overtime(D, w, y, m) {          // сверхурочные к оплате: в последнем месяце периода или в месяце увольнения; иначе null
  const settle = w.leave ? w.leave.slice(0, 7) === mkey(y, m) : m % (Number(D.period) || 3) === 0;
  if (!settle) return null;
  const p = periodStat(D, w, y, m), over = Math.max(0, -p.rest);
  return { over: r2(over), holOver: p.holOver, pay: r2(Math.max(0, over - p.holOver)) };
}

// ---------- проверки ввода (возвращают код ошибки или null) ----------
const normName = s => String(s == null ? "" : s).trim().replace(/\s+/g, " ").toLocaleLowerCase("az");
function checkGeneral(f, v) {
  if (f === "org") return String(v).trim() ? null : "empty";
  if (f === "period") return PERIODS.includes(Number(v)) ? null : "range";
  if (f === "minRest") return Number(v) >= 12 && Number(v) <= 24 ? null : "minRest";
  if (f === "maxDay") return Number(v) >= 1 && Number(v) <= 12 ? null : "maxDay";
  return "range";
}
function checkShift(D, i, f, v) {
  const s = Object.assign({}, D.shifts[i]);
  if (f === "code") {
    const c = String(v).trim(); if (!c) return "empty"; if (c.length > 3) return "codeLong";
    return D.shifts.some((x, j) => j !== i && normName(x.code) === normName(c)) ? "dupCode" : null;
  }
  if (f === "brk") { if (!Number.isInteger(Number(v)) || v === "" || Number(v) < 0 || Number(v) > 180) return "brk"; s.brk = Number(v); }
  else { if (!isTime(v)) return "time"; s[f] = v; }
  if (!isTime(s.start) || !isTime(s.end)) return null;       // вторая половина ещё не заполнена
  if (s.start === s.end) return "time";
  const h = work(makeCell(s)).hours;
  return h <= 0 ? "time" : h > D.maxDay ? "tooLong" : null;
}
function checkOutlet(D, i, f, v) {
  if (f === "min") return Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 99 ? null : "range";
  if (!normName(v)) return "empty";
  return D.outlets.some((x, j) => j !== i && normName(x.name) === normName(v)) ? "dupName" : null;
}
function checkWorker(D, i, f, v) {
  const w = D.staff[i];
  if (f === "name") { if (!normName(v)) return "empty"; return D.staff.some((x, j) => j !== i && normName(x.name) === normName(v)) ? "dupWorker" : null; }
  if (f === "rate") return Number(v) >= 0.1 && Number(v) <= 1 ? null : "rate";
  if (f === "week") return [36, 40].includes(Number(v)) ? null : "range";
  if (f === "outlet") return D.outlets.some(o => o.name === v) ? null : "range";
  if (f === "hire" || f === "leave") {
    if (v !== "" && !isDate(v)) return "date";
    const hire = f === "hire" ? v : w.hire, leave = f === "leave" ? v : w.leave;
    if (hire && leave && hire > leave) return "dates";
    for (const k of Object.keys(D.cells)) { const [id, ds] = k.split("|"); if (+id !== w.id) continue; if (hire && ds < hire) return "cellsBefore"; if (leave && ds > leave) return "cellsAfter"; }
  }
  return null;
}
function parseDm(text, year) {           // «1.01, 20.01» → {list: ["01-01", "01-20"], bad: [непонятые записи]}
  const list = [], bad = [];
  for (const x of String(text).split(/[,;\s]+/).map(t => t.trim()).filter(Boolean)) {
    const mt = /^(\d{1,2})[.\/-](\d{1,2})\.?$/.exec(x), md = mt && `${pad(+mt[2])}-${pad(+mt[1])}`;
    if (md && isDate(`${year}-${md}`)) { if (!list.includes(md)) list.push(md); } else bad.push(x);
  }
  return { list: list.sort(), bad };
}
const workerHasData = (D, id) => Object.keys(D.cells).some(k => k.startsWith(id + "|")) || Object.values(D.frozen || {}).some(f => f[id]);

// ---------- загрузка: приведение к текущей версии и проверка целостности ----------
function emptyData() { return { v: VERSION, org: "", period: 3, minRest: 12, maxDay: 12, outlets: [], shifts: [], staff: [], cells: {}, cal: {}, frozen: {} }; }
function migrate(raw) {                  // принимает содержимое файла данных любой версии; null — это не файл программы
  let D = raw && typeof raw === "object" ? (raw.D && typeof raw.D === "object" ? raw.D : raw) : null;
  if (!D || typeof D.cells !== "object" || !Array.isArray(D.staff) || !Array.isArray(D.shifts)) return null;
  D = JSON.parse(JSON.stringify(D));
  if ((D.v || 1) > VERSION) return null;                    // файл от более новой программы
  if ((D.v || 1) < 2) {                                      // версия 1: время бралось из справочника смен, отсутствие лежало в поле c
    const cells = {};
    for (const [k, c] of Object.entries(D.cells)) {
      if (!c || c.c == null || c.c === "") continue;
      if (ABS.includes(c.c)) { cells[k] = { a: c.c }; continue; }
      const sh = D.shifts.find(x => String(x.code).toLowerCase() === String(c.c).toLowerCase()); if (!sh) continue;
      const n = makeCell(sh); if (c.s) n.s = c.s; if (c.e) n.e = c.e; cells[k] = n;
    }
    D.cells = cells;
  }
  const base = emptyData();
  for (const k of Object.keys(base)) if (D[k] == null) D[k] = base[k];
  D.outlets = D.outlets.map(o => ({ name: String(o.name), min: Number(o.min) || 0 }));
  D.staff = D.staff.map(w => ({ id: w.id, name: String(w.name || ""), pos: String(w.pos || ""), outlet: String(w.outlet || ""), hire: w.hire || "", leave: w.leave || "", rate: Number(w.rate) || 1, week: Number(w.week) === 36 ? 36 : 40, minor: !!w.minor }));
  D.shifts = D.shifts.map(s => ({ code: String(s.code), start: s.start, end: s.end, brk: Number(s.brk) || 0 }));
  D.v = VERSION;
  return D;
}
function validate(D) {                   // список нарушений целостности; пустой — данные можно загружать
  const e = [], ids = new Set();
  if (!PERIODS.includes(Number(D.period))) e.push("period");
  if (!(D.minRest >= 0 && D.minRest <= 24) || !(D.maxDay >= 1 && D.maxDay <= 24)) e.push("limits");
  for (const s of D.shifts) if (!isTime(s.start) || !isTime(s.end)) e.push("shift " + s.code);
  for (const w of D.staff) {
    if (!Number.isInteger(w.id) || ids.has(w.id)) e.push("staff id " + w.id); ids.add(w.id);
    if ((w.hire && !isDate(w.hire)) || (w.leave && !isDate(w.leave))) e.push("staff dates " + w.id);
  }
  for (const [k, c] of Object.entries(D.cells)) {
    const [id, ds] = k.split("|");
    if (!ids.has(+id) || !isDate(ds)) { e.push("cell " + k); continue; }
    const ok = c && (c.a ? ABS.includes(c.a) : isTime(c.ps) && isTime(c.pe) && (c.s == null || isTime(c.s)) && (c.e == null || isTime(c.e)));
    if (!ok) e.push("cell " + k);
  }
  for (const [y, c] of Object.entries(D.cal)) if (!/^\d{4}$/.test(y) || !c || !["hol", "mourn", "off"].every(f => Array.isArray(c[f]) && c[f].every(x => isDate(`${y}-${x}`)))) e.push("calendar " + y);
  for (const [k, f] of Object.entries(D.frozen)) if (!/^\d{4}-\d{2}$/.test(k) || !f || typeof f !== "object") e.push("frozen " + k);
  return e;
}

if (typeof module !== "undefined") module.exports = { VERSION, ABS, PERIODS, pad, iso, mdays, r2, hm, fmtT, isTime, isDate, addDays, dayType, isHoliday, calNorm, yearNorm, makeCell, work, cellOf, workOf, inStaff, nightOf, restBefore, violations, mkey, isClosed, monthStatLive, monthStat, closeMonth, openMonth, periodMonths, periodStat, overtime, normName, checkGeneral, checkShift, checkOutlet, checkWorker, parseDm, workerHasData, emptyData, migrate, validate };
