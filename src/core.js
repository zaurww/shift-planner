"use strict";
// Расчётное ядро: только чистые функции, без экрана и без хранения. Встраивается в программу сборкой и подключается тестами (Node).
// Правила расчёта и их правовое основание — docs/calculation.md. Формат данных — docs/data-format.md.
const VERSION = 5;
const pad = n => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const mdays = (y, m) => new Date(y, m, 0).getDate();
const r2 = x => Math.round(x * 100) / 100;
const hm = s => { const [h, m] = s.split(":").map(Number); return h + m / 60; };
const fmtT = h => { h = ((h % 24) + 24) % 24; let hh = Math.floor(h + 1e-9), mm = Math.round((h - hh) * 60); if (mm === 60) { hh = (hh + 1) % 24; mm = 0; } return `${pad(hh)}:${pad(mm)}`; };
const isTime = s => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function parseTime(v) {                  // время, набранное руками, в 24-часовом виде: «9», «9:30», «9.30», «930», «0930» → «09:30»; неверное → null
  const m = /^(\d{1,2})(?:[:.,\- ](\d{2})|(\d{2}))?$/.exec(String(v == null ? "" : v).trim()); if (!m) return null;
  const s = pad(m[1]) + ":" + (m[2] || m[3] || "00"); return isTime(s) ? s : null;
}
function isDate(s) { if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const [y, m, d] = s.split("-").map(Number); return m >= 1 && m <= 12 && d >= 1 && d <= mdays(y, m); }
function addDays(ds, by) { const [y, m, d] = ds.split("-").map(Number); const t = new Date(y, m - 1, d + by); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
const ABS = ["M", "X", "O", "D", "N"];   // отпуск, больничный, без оплаты, другое освобождение с сохранением среднего заработка, неявка без причины
const ABS_NORM = ["M", "X", "O", "D"];        // отсутствия, уменьшающие норму; неявка без причины норму не уменьшает (docs/calculation.md)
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
const minorNight = wk => [[-4, 7], [20, 31], [44, 55]].reduce((n, [a, b]) => n + Math.max(0, Math.min(wk.end, b) - Math.max(wk.start, a)), 0);   // ночь для работника до 18 лет — с 20:00 до 07:00 (ст. 254.2); для оплаты ночные часы по-прежнему считает nightOf
function touchesHoliday(D, ds, wk) { return (wk.end > wk.start && isHoliday(D, ds)) || (wk.end > 24 && isHoliday(D, addDays(ds, 1))); }   // смена хотя бы частью попала на праздник или день скорби
function restBefore(D, id, ds, wk) { const p = workOf(D, id, addDays(ds, -1)); return p ? r2(wk.start + 24 - p.end) : null; }
const ABS_KEYS = { m: "M", x: "X", "ö": "O", o: "O", i: "N", "ı": "N", g: "N", d: "D", "д": "D", "о": "M", "м": "M", "б": "X", "х": "X", "а": "O", "н": "N" };
const physKey = code => /^Key[A-Z]$/.test(String(code)) ? String(code).slice(3).toLowerCase() : "";   // латинская буква, нарисованная на клавише: нужна, когда включена другая раскладка и клавиша M даёт «ь»
const absKey = (key, code) => ABS_KEYS[String(key).toLocaleLowerCase("az")] || ABS_KEYS[physKey(code)] || null;   // клавиша отсутствия в графике: M, X, Ö, İ (или О, Б, А, Н в русской раскладке) → код отсутствия
function earliestStart(D, id, ds) {      // с какого часа сегодня можно начинать после вчерашней смены (по её фактическому концу); null — когда угодно; 24 и больше — сегодня нельзя
  const p = workOf(D, id, addDays(ds, -1)); if (!p) return null;
  const h = r2(p.end + D.minRest - 24); return h > 0 ? h : null;
}
function violations(D, w, ds) {          // [{kind: "rest" | "long" | "minor" | "minorHol"}]
  const wk = workOf(D, w.id, ds), out = []; if (!wk) return out;
  if (wk.hours > D.maxDay) out.push({ kind: "long", hours: wk.hours });
  const r = restBefore(D, w.id, ds, wk);
  if (r !== null && r < D.minRest) out.push({ kind: "rest", rest: r, prevEnd: workOf(D, w.id, addDays(ds, -1)).end, start: wk.start });
  if (w.minor && minorNight(wk) > 0) out.push({ kind: "minor", night: r2(minorNight(wk)) });
  if (w.minor && touchesHoliday(D, ds, wk)) out.push({ kind: "minorHol" });
  return out;
}

// ---------- итоги ----------
const mkey = (y, m) => `${y}-${pad(m)}`;
const isClosed = (D, y, m) => !!(D.frozen && D.frozen[mkey(y, m)]);
function monthStatLive(D, w, y, m) {     // часы, личная норма, ночные, праздничные за месяц — по текущим данным
  let hours = 0, norm = 0, night = 0, hol = 0, days = 0, miss = 0, cal = 0, paid = 0;
  for (let d = 1; d <= mdays(y, m); d++) {
    const ds = iso(y, m, d), c = cellOf(D, w.id, ds), dn = calNorm(D, ds, Number(w.week) || 40);
    cal += dn; if (inStaff(w, ds) && !(c && ABS.includes(c.a))) paid += dn;   // cal — норма месяца по календарю (на неё делится оклад, ст. 149.3); paid — часы, за которые начисляется оклад: без дней вне штата и всех отсутствий, включая неявку
    if (inStaff(w, ds) && !(c && ABS_NORM.includes(c.a))) norm += calNorm(D, ds, Number(w.week) || 40);
    if (c && c.a === "N") miss++;
    const wk = work(c); if (!wk) continue;
    days++; hours += wk.hours; night += nightOf(wk);
    const span = wk.end - wk.start, today = Math.min(wk.end, 24) - wk.start, tomorrow = Math.max(0, wk.end - 24);
    if (span > 0) hol += wk.hours * ((isHoliday(D, ds) ? today : 0) + (isHoliday(D, addDays(ds, 1)) ? tomorrow : 0)) / span;
  }
  const rate = Number(w.rate) || 1;
  return { hours: r2(hours), norm: r2(norm * rate), night: r2(night), hol: r2(hol), days, miss, cal: r2(cal * rate), paid: r2(paid * rate) };
}
function monthStat(D, w, y, m) {         // закрытый месяц отдаёт зафиксированные итоги: их не меняют ни настройки, ни календарь
  const f = D.frozen && D.frozen[mkey(y, m)];
  return f && f[w.id] ? f[w.id] : monthStatLive(D, w, y, m);
}
// ---------- доплата за ночь и за многосменный режим (ст. 166; постановление Кабинета Министров № 74 от 05.04.2001; Разъяснение Минтруда № 9-1, п. 4 и 6) ----------
// Многосменный режим — на точке в этом месяце стоят две и более разные смены не длиннее 8 ч (без перерыва). Смена определяется плановым временем ячейки (ps, pe).
// Ночная смена — не меньше половины её времени с 22:00 до 06:00; вечерняя — смена перед ночной по часу начала. Остальные смены — доплата только за ночные часы.
const shiftKey = c => c.ps + "-" + c.pe;
const planned = c => c && c.ps && c.pe ? work({ ps: c.ps, pe: c.pe, b: c.b }) : null;
function shiftRegime(D, outlet, y, m) {  // {night: [ключи ночных смен], eve: [ключи вечерних смен]}; пусто — режим не многосменный или ночной смены нет
  const all = new Map(), mk = mkey(y, m) + "-";
  for (const w of D.staff) if (w.outlet === outlet) for (let d = 1; d <= mdays(y, m); d++) {
    const c = cellOf(D, w.id, mk + pad(d)), p = planned(c);
    if (p && p.hours <= 8 && !all.has(shiftKey(c))) all.set(shiftKey(c), p);
  }
  const list = [...all].sort((a, b) => a[1].start - b[1].start || a[1].end - b[1].end), night = [], eve = [];
  if (list.length < 2) return { night, eve };
  const isNight = p => nightOf(p) * 2 >= p.end - p.start;
  list.forEach(([k, p], i) => { if (!isNight(p)) return; night.push(k); const prev = list[(i + list.length - 1) % list.length]; if (!isNight(prev[1]) && !eve.includes(prev[0])) eve.push(prev[0]); });
  return { night, eve };
}
function nightPayLive(D, w, y, m, reg) { // часы к доплате за месяц: nsh — все часы ночных смен, eve — все часы вечерних смен, nplain — ночные часы остальных смен
  reg = reg || shiftRegime(D, w.outlet, y, m); let nsh = 0, eve = 0, nplain = 0;
  for (let d = 1; d <= mdays(y, m); d++) {
    const c = cellOf(D, w.id, iso(y, m, d)), wk = work(c); if (!wk) continue;
    if (reg.night.includes(shiftKey(c))) nsh += wk.hours; else if (reg.eve.includes(shiftKey(c))) eve += wk.hours; else nplain += nightOf(wk);
  }
  return { nsh: r2(nsh), eve: r2(eve), nplain: r2(nplain) };
}
function nightPay(D, w, y, m, reg) {     // закрытый месяц отдаёт зафиксированное; месяц, закрытый до появления этого расчёта, считается по его ячейкам
  const f = D.frozen && D.frozen[mkey(y, m)], s = f && f[w.id];
  return s && s.nsh != null ? { nsh: s.nsh, eve: s.eve, nplain: s.nplain } : nightPayLive(D, w, y, m, reg);
}
function payBase(D, w, y, m) {          // {cal, paid} для свода; месяц, закрытый до появления этих чисел, считается по текущим данным
  const s = monthStat(D, w, y, m); if (s.cal != null) return { cal: s.cal, paid: s.paid };
  const l = monthStatLive(D, w, y, m); return { cal: l.cal, paid: l.paid };
}
function absDays(D, w, y, m) {           // дни отсутствий за месяц по видам — по ячейкам графика
  const n = {}; for (const a of ABS) n[a] = 0;
  for (let d = 1; d <= mdays(y, m); d++) { const c = cellOf(D, w.id, iso(y, m, d)); if (c && ABS.includes(c.a)) n[c.a]++; }
  return n;
}
function payTotal(s, np, ot) {           // всё, что начисляется сверх оклада, в часовых ставках — по наименьшим размерам закона (ст. 164.1, 165.1, 166; постановление № 74)
  const over = Math.min(s.hol, Math.max(0, s.hours - s.norm));
  return r2(0.2 * np.nplain + 0.2 * np.eve + 0.4 * np.nsh + (s.hol - over) + 2 * over + 2 * (ot ? ot.pay : 0));
}
function closeMonth(D, y, m, key) {      // если задан код проверяющего — только с ключом этого кода; возвращает, выполнено ли
  if (!keyOk(D, key)) return false;
  const f = {}, mk = mkey(y, m), regs = {}; for (const w of D.staff) f[w.id] = Object.assign(monthStatLive(D, w, y, m), nightPayLive(D, w, y, m, regs[w.outlet] || (regs[w.outlet] = shiftRegime(D, w.outlet, y, m)))); D.frozen[mk] = f;
  if (D.lock) { D.lock.months[mk] = monthSig(D, key, mk); D.lock.all = listSig(D, key); }
  return true;
}
function openMonth(D, y, m, key) {
  if (!keyOk(D, key)) return false;
  delete D.frozen[mkey(y, m)];
  if (D.lock) { delete D.lock.months[mkey(y, m)]; D.lock.all = listSig(D, key); }
  return true;
}
function periodMonths(D, m) { const p = Number(D.period) || 3, first = Math.floor((m - 1) / p) * p + 1; return Array.from({ length: p }, (_, i) => first + i); }
function periodStat(D, w, y, m) {        // учётный период, в который входит месяц m
  let hours = 0, norm = 0, holOver = 0;
  for (const mm of periodMonths(D, m)) { const s = monthStat(D, w, y, mm); hours += s.hours; norm += s.norm; holOver += Math.min(s.hol, Math.max(0, s.hours - s.norm)); }
  return { hours: r2(hours), norm: r2(norm), rest: r2(norm - hours), holOver: r2(holOver) };
}
function deducted(D, w, y) {             // что вычтено из нормы года: по видам отсутствия — дни и часы по производственному календарю; out — часы дней вне штата; miss — дни неявки (норму не уменьшают)
  const by = {}, rate = Number(w.rate) || 1, week = Number(w.week) || 40; let hours = 0, out = 0, miss = 0; for (const a of ABS_NORM) by[a] = { days: 0, hours: 0 };
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= mdays(y, m); d++) {
    const ds = iso(y, m, d), c = cellOf(D, w.id, ds), n = calNorm(D, ds, week) * rate;
    if (!inStaff(w, ds)) { out += n; continue; }
    if (c && c.a === "N") miss++;
    if (c && ABS_NORM.includes(c.a)) { by[c.a].days++; by[c.a].hours += n; hours += n; }
  }
  for (const a of ABS_NORM) by[a].hours = r2(by[a].hours);
  return { by, hours: r2(hours), out: r2(out), miss };
}
function yearBalance(D, w, y) {          // страница «Баланс»: по месяцам года — часы, норма и разница с нормой; месяц без единой смены и неявки ещё не заполнен и в итог не входит
  const months = []; let hours = 0, norm = 0, yearNorm = 0;
  for (let m = 1; m <= 12; m++) { const s = monthStat(D, w, y, m), on = s.days > 0 || s.hours > 0 || s.miss > 0; months.push({ hours: s.hours, norm: s.norm, diff: on ? r2(s.hours - s.norm) : null }); yearNorm += s.norm; if (on) { hours += s.hours; norm += s.norm; } }
  return { months, hours: r2(hours), norm: r2(norm), diff: r2(hours - norm), yearNorm: r2(yearNorm), left: r2(yearNorm - hours), ded: deducted(D, w, y) };   // yearNorm — личная норма всего года, left — сколько от неё осталось
}
function overtime(D, w, y, m) {          // сверхурочные к оплате: в последнем месяце периода или в месяце увольнения; иначе null
  const settle = w.leave ? w.leave.slice(0, 7) === mkey(y, m) : m % (Number(D.period) || 3) === 0;
  if (!settle) return null;
  const p = periodStat(D, w, y, m), over = Math.max(0, -p.rest);
  return { over: r2(over), holOver: p.holOver, pay: r2(Math.max(0, over - p.holOver)) };
}

// ---------- быстрый ввод (возвращают список постановок {id, ds, cell}; сами данные не меняют) ----------
function planOf(D, c) {                  // новая постановка по образцу ячейки: null — выходной, undefined — такой смены в справочнике уже нет
  if (!c || !c.c) return null;           // время берётся из справочника на сегодня: копия — это новая постановка, а не перенос старого времени
  const sh = D.shifts.find(x => String(x.code) === c.c && isTime(x.start) && isTime(x.end)); return sh ? makeCell(sh) : undefined;
}
function repeatDays(D, ids, from, to) {  // дни from…to повторяются по кругу до конца месяца; отсутствия и дни с фактическим временем не трогаются
  const list = [], [y, m] = from.split("-").map(Number), d1 = +from.slice(8), k = +to.slice(8) - d1 + 1; let lost = 0;
  for (const id of ids) for (let d = d1 + k; d <= mdays(y, m); d++) {
    const ds = iso(y, m, d), old = cellOf(D, id, ds); if (old && (old.a || old.s || old.e)) continue;
    const cell = planOf(D, cellOf(D, id, iso(y, m, d1 + (d - d1) % k)));
    if (cell === undefined) lost++; else if (cell || old) list.push({ id, ds, cell });
  }
  return { list, lost };
}
function copyMonth(D, y, m) {            // смены прошлого месяца по дням недели (день минус 4 недели, для 29–31 числа — минус 5); только в пустые ячейки
  const list = [], first = iso(y, m, 1); let lost = 0;
  if (isClosed(D, y, m)) return { list, lost };
  for (const w of D.staff) for (let d = 1; d <= mdays(y, m); d++) {
    const ds = iso(y, m, d); if (!inStaff(w, ds) || cellOf(D, w.id, ds)) continue;
    let src = addDays(ds, -28); if (src >= first) src = addDays(src, -7);
    const cell = planOf(D, cellOf(D, w.id, src));
    if (cell === undefined) lost++; else if (cell) list.push({ id: w.id, ds, cell });
  }
  return { list, lost };
}

// ---------- код проверяющего и контрольная подпись закрытых месяцев ----------
// D.lock = { salt, check, months: { "ГГГГ-ММ": подпись }, all: подпись списка закрытых месяцев }. Сам код нигде не хранится.
const SHA_H = [], SHA_K = [];
for (let n = 2; SHA_K.length < 64; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) p = false; if (!p) continue; if (SHA_H.length < 8) SHA_H.push((Math.sqrt(n) % 1) * 4294967296 >>> 0); SHA_K.push((Math.cbrt(n) % 1) * 4294967296 >>> 0); }
const utf8 = s => Array.from(new TextEncoder().encode(String(s)));
const unhex = h => h.match(/../g).map(x => parseInt(x, 16));
function sha256(data) {                  // строка (UTF-8) или массив байтов → 64 шестнадцатеричных знака
  const b = typeof data === "string" ? utf8(data) : data.slice(), bits = b.length * 8, rot = (x, k) => (x >>> k) | (x << (32 - k));
  b.push(128); while (b.length % 64 !== 56) b.push(0);
  for (let i = 7; i >= 0; i--) b.push(Math.floor(bits / Math.pow(2, i * 8)) % 256);
  const H = SHA_H.slice(), w = new Array(64);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (b[o + 4 * i] << 24 | b[o + 4 * i + 1] << 16 | b[o + 4 * i + 2] << 8 | b[o + 4 * i + 3]) >>> 0;
    for (let i = 16; i < 64; i++) { const x = w[i - 15], z = w[i - 2]; w[i] = (w[i - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7] + (rot(z, 17) ^ rot(z, 19) ^ (z >>> 10))) >>> 0; }
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) >>> 0, t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    [a, bb, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
  }
  return H.map(v => v.toString(16).padStart(8, "0")).join("");
}
function hmac(key, msg) {                // HMAC-SHA-256, ключ и сообщение — строки
  let k = utf8(key); if (k.length > 64) k = unhex(sha256(k)); while (k.length < 64) k.push(0);
  return sha256(k.map(x => x ^ 0x5c).concat(unhex(sha256(k.map(x => x ^ 0x36).concat(utf8(msg))))));
}
const checkCode = v => { const n = String(v == null ? "" : v).trim().length; return n >= 4 && n <= 32 ? null : "code"; };
function lockKey(code, salt) { let h = sha256(salt + "|" + String(code).trim()); for (let i = 0; i < 5000; i++) h = sha256(h + salt); return h; }
const keyCheck = key => sha256("check|" + key);
const keyOk = (D, key) => !D.lock || (typeof key === "string" && keyCheck(key) === D.lock.check);
function codeKey(D, code) { if (!D.lock) return null; const key = lockKey(code, D.lock.salt); return keyOk(D, key) ? key : null; }   // ключ по коду; null — код неверный
const canon = x => Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.keys(x).sort().map(k => [k, canon(x[k])]) : x;
function monthSig(D, key, mk) {          // подпись закрытого месяца: все его ячейки и зафиксированные итоги
  const cells = Object.keys(D.cells).filter(k => k.split("|")[1].slice(0, 7) === mk).sort().map(k => [k, D.cells[k]]);
  return hmac(key, JSON.stringify(canon([mk, cells, D.frozen[mk] || null])));
}
const listSig = (D, key) => hmac(key, "all|" + Object.keys(D.lock.months).sort().join(","));
function verifyLock(D, key) {            // что изменено в обход программы: [{mk, kind: "changed" | "unsigned" | "opened"}], {mk: null, kind: "list"}
  const out = [], lk = D.lock;
  for (const mk of [...new Set(Object.keys(D.frozen).concat(Object.keys(lk.months)))].sort()) {
    if (!D.frozen[mk]) out.push({ mk, kind: "opened" }); else if (!lk.months[mk]) out.push({ mk, kind: "unsigned" }); else if (lk.months[mk] !== monthSig(D, key, mk)) out.push({ mk, kind: "changed" });
  }
  if (lk.all !== listSig(D, key)) out.push({ mk: null, kind: "list" });
  return out;
}
function setLock(D, code, salt, skip) {  // задать или сменить код: закрытые месяцы подписываются, кроме перечисленных в skip (изменённых в обход программы)
  const key = lockKey(code, salt); D.lock = { salt: String(salt), check: keyCheck(key), months: {}, all: "" };
  for (const mk of Object.keys(D.frozen)) if (!(skip || []).includes(mk)) D.lock.months[mk] = monthSig(D, key, mk);
  D.lock.all = listSig(D, key); return key;
}
function keepLocked(cur, next) {         // возврат к прежнему состоянию (копия дня) не трогает код и закрытые им месяцы: они берутся из текущих данных
  if (!cur.lock) { next.lock = null; return next; }
  const keep = JSON.parse(JSON.stringify({ cells: cur.cells, frozen: cur.frozen, lock: cur.lock })), inM = k => !!keep.frozen[k.split("|")[1].slice(0, 7)];
  for (const k of Object.keys(next.cells)) if (inM(k)) delete next.cells[k];
  for (const k of Object.keys(keep.cells)) if (inM(k)) next.cells[k] = keep.cells[k];
  next.frozen = keep.frozen; next.lock = keep.lock; return next;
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
const STAFF_COLS = ["name", "pos", "outlet", "hire", "leave", "rate", "week", "minor"];   // столбцы таблицы работников по порядку
function parseDate(v) {                  // дата из Excel: «8.12.2026», «08/12/2026», «2026-12-08» → «2026-12-08»; пусто → «»; неверная → null
  const s = String(v == null ? "" : v).trim(); if (!s) return "";
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), r = m ? iso(+m[1], +m[2], +m[3]) : null;
  if (!m && (m = /^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/.exec(s))) r = iso(+m[3], +m[2], +m[1]);
  return r && isDate(r) ? r : null;
}
function pasteStaff(D, i0, f0, text) {   // ячейки из Excel, вставленные в таблицу работников начиная со строки i0 и столбца f0 → {staff, rows, added} или {err: {row, field, value, code}}; всё или ничего
  const c0 = STAFF_COLS.indexOf(f0); if (c0 < 0 || !D.staff[i0]) return { err: { row: i0 + 1, field: "name", value: "", code: "range" } };
  let rows = String(text).replace(/\r/g, "").split("\n").map(l => l.split("\t").map(x => x.trim().replace(/\s+/g, " "))).filter(r => r.some(x => x));
  if (c0 === 0 && rows.length && rows.every(r => r.length > 1 && /^\d+[.)]?$/.test(r[0]))) rows = rows.map(r => r.slice(1));   // слева скопирован столбец с номерами по порядку
  const X = Object.assign({}, D, { staff: D.staff.map(w => Object.assign({}, w)) }), yes = ["1", "+", "bəli", "beli", "hə", "да", "yes", "true", "x", "✓"], no = ["0", "-", "xeyr", "yox", "нет", "no", "false"];
  let added = 0, id = Math.max(0, ...X.staff.map(w => w.id));
  for (let r = 0; r < rows.length; r++) {
    const i = i0 + r, row = rows[r], bad = (field, value, code) => ({ err: { row: i + 1, field, value, code } });
    if (row.length > STAFF_COLS.length - c0) return bad(STAFF_COLS[STAFF_COLS.length - 1], row[STAFF_COLS.length - c0], "pasteCols");
    if (!X.staff[i]) { if (c0 > 0) return bad("name", "", "pasteName"); X.staff.push({ id: ++id, name: "", pos: "", outlet: X.staff[i - 1].outlet, hire: "", leave: "", rate: 1, week: 40, minor: false }); added++; }   // точка, если её нет во вставке, — как у строки выше
    const w = X.staff[i];
    for (let k = 0; k < row.length; k++) {
      const f = STAFF_COLS[c0 + k], raw = row[k]; let v = raw;
      if (f === "pos") { w.pos = raw; continue; }
      if (f === "outlet") { if (!raw) continue; const o = X.outlets.find(o => normName(o.name) === normName(raw)); if (!o) return bad(f, raw, "pasteOutlet"); w.outlet = o.name; continue; }
      if (f === "minor") { const s = raw.toLocaleLowerCase("az"); if (!s) continue; if (yes.includes(s)) w.minor = true; else if (no.includes(s)) w.minor = false; else return bad(f, raw, "range"); continue; }
      if (f === "rate" || f === "week") { if (!raw) continue; v = Number(raw.replace(",", ".")); }
      if (f === "hire" || f === "leave") { v = parseDate(raw); if (v === null) return bad(f, raw, "date"); if (f === "hire" && c0 + row.length > 4) w.leave = ""; }   // дата увольнения идёт следом в этой же строке
      const err = checkWorker(X, i, f, v); if (err) return bad(f, raw, err);
      w[f] = v;
    }
  }
  return { staff: X.staff, rows: rows.length, added };
}
function newerVersion(a, b) {            // номер версии программы a новее, чем b («1.10.0» новее «1.9.3»)
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); if (x.concat(y).some(n => !Number.isInteger(n) || n < 0)) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
const UPD_EVERY = 3600000;               // проверка обновлений — не чаще раза в час
const updateDue = (last, now) => !(Number(last) > 0) || now - last >= UPD_EVERY || now < last;   // пора ли спрашивать номер последней версии: ни разу не спрашивали, прошёл час или часы компьютера перевели назад
const hasData = D => !!(D.staff.length || D.shifts.length || D.outlets.length || Object.keys(D.cells).length || Object.keys(D.frozen || {}).length || String(D.org || "").trim());   // в данных есть что терять
function fromNewer(raw) {                // файл данных создан более новой программой, чем эта
  const d = raw && typeof raw === "object" ? (raw.D && typeof raw.D === "object" ? raw.D : raw) : null;
  return !!d && Number(d.v || raw.v) > VERSION;
}
const workerHasData = (D, id) => Object.keys(D.cells).some(k => k.startsWith(id + "|")) || Object.values(D.frozen || {}).some(f => f[id]);

// ---------- загрузка: приведение к текущей версии и проверка целостности ----------
function emptyData() { return { v: VERSION, org: "", period: 3, minRest: 12, maxDay: 12, outlets: [], shifts: [], staff: [], cells: {}, cal: {}, frozen: {}, lock: null }; }
function blankCopy(D) {                  // заготовка для другой организации: правила, смены, точки и календарь — без названия, работников, графика, закрытых месяцев и кода проверяющего
  const cp = x => JSON.parse(JSON.stringify(x));
  return Object.assign(emptyData(), { period: D.period, minRest: D.minRest, maxDay: D.maxDay, outlets: cp(D.outlets), shifts: cp(D.shifts), cal: cp(D.cal) });
}
function migrate(raw) {                  // принимает содержимое файла данных любой версии; null — это не файл программы
  let D = raw && typeof raw === "object" ? (raw.D && typeof raw.D === "object" ? raw.D : raw) : null;
  if (!D || typeof D.cells !== "object" || !Array.isArray(D.staff) || !Array.isArray(D.shifts)) return null;
  D = JSON.parse(JSON.stringify(D));
  if ((D.v || 1) > VERSION) return null;                    // файл от более новой программы
  if ((D.v || 1) < 2) {                                      // версия 1: время бралось из справочника смен, отсутствие лежало в поле c
    const cells = {};
    for (const [k, c] of Object.entries(D.cells)) {
      if (!c || c.c == null || c.c === "") continue;
      if (["M", "X", "O"].includes(c.c)) { cells[k] = { a: c.c }; continue; }   // только отсутствия, которые были в версии 1
      const sh = D.shifts.find(x => String(x.code).toLowerCase() === String(c.c).toLowerCase()); if (!sh) continue;
      const n = makeCell(sh); if (c.s) n.s = c.s; if (c.e) n.e = c.e; cells[k] = n;
    }
    D.cells = cells;
  }
  // версия 4 → 5: добавлено отсутствие «D» (другое освобождение с сохранением среднего заработка, норму уменьшает); прежние данные не меняются
  // версия 3 → 4: добавлено отсутствие «N» (неявка без причины); прежние данные не меняются, номер повышен, чтобы старая программа такой файл не открывала
  // версия 2 → 3: добавлен код проверяющего (lock); в старых файлах его нет — подставляется «не задан» ниже, остальное без изменений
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
  const hex = s => typeof s === "string" && /^[0-9a-f]{64}$/.test(s), lk = D.lock;
  if (lk != null && !(typeof lk === "object" && typeof lk.salt === "string" && hex(lk.check) && hex(lk.all) && lk.months && typeof lk.months === "object" && Object.entries(lk.months).every(([k, v]) => /^\d{4}-\d{2}$/.test(k) && hex(v)))) e.push("lock");
  return e;
}

if (typeof module !== "undefined") module.exports = { updateDue, UPD_EVERY, payBase, absDays, payTotal, shiftRegime, nightPayLive, nightPay, minorNight, touchesHoliday, physKey, deducted, absKey, earliestStart, newerVersion, hasData, fromNewer, yearBalance, ABS_NORM, parseTime, parseDate, pasteStaff, STAFF_COLS, planOf, repeatDays, copyMonth, sha256, hmac, checkCode, lockKey, codeKey, monthSig, verifyLock, setLock, keepLocked, VERSION, ABS, PERIODS, pad, iso, mdays, r2, hm, fmtT, isTime, isDate, addDays, dayType, isHoliday, calNorm, yearNorm, makeCell, work, cellOf, workOf, inStaff, nightOf, restBefore, violations, mkey, isClosed, monthStatLive, monthStat, closeMonth, openMonth, periodMonths, periodStat, overtime, normName, checkGeneral, checkShift, checkOutlet, checkWorker, parseDm, workerHasData, emptyData, blankCopy, migrate, validate };
