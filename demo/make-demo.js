"use strict";
// Собирает демонстрационный файл данных dist/demo-2026.json (выкладывается рядом с программой): условная организация, 13 условных работников,
// у каждого — свой случай управления балансом часов за год. Запуск: node demo/make-demo.js
// Данные вымышленные. Описание случаев — docs/demo.md.
const fs = require("fs"), path = require("path"), c = require("../src/core.js");
const CAL = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/calendars.json"), "utf8"));
const Y = 2026, D = c.emptyData();
D.org = "Demo — şərti məlumat"; D.period = 12;
for (const [y, v] of Object.entries(CAL)) D.cal[y] = { hol: v.hol, mourn: v.mourn, off: v.off };
D.outlets = [{ name: "Kafe", min: 0 }, { name: "Mağaza 24 saat", min: 0 }];
D.shifts = [["1", "07:00", "15:30", 30], ["2", "08:00", "16:30", 30], ["7", "15:00", "23:30", 30], ["A", "08:00", "16:00", 0], ["B", "16:00", "00:00", 0], ["C", "00:00", "08:00", 0]].map(x => ({ code: x[0], start: x[1], end: x[2], brk: x[3] }));
const shift = code => D.shifts.find(s => s.code === code);
let nextId = 0;
function worker(name, pos, outlet, extra) { const w = Object.assign({ id: ++nextId, name, pos, outlet, hire: "", leave: "", rate: 1, week: 40, minor: false }, extra || {}); D.staff.push(w); return w; }
const put = (w, ds, code) => { D.cells[w.id + "|" + ds] = c.makeCell(shift(code)); };
const mark = (w, from, to, a) => { for (let ds = from; ds <= to; ds = c.addDays(ds, 1)) D.cells[w.id + "|" + ds] = { a }; };
const workdays = m => { let n = 0; for (let d = 1; d <= c.mdays(Y, m); d++) if (c.dayType(D, c.iso(Y, m, d)) === "R") n++; return n; };
function fill(w, m, n, code) {           // n смен в месяце: сначала рабочие дни календаря по порядку, потом субботы и остальные выходные; праздники и занятые дни пропускаются
  const days = []; for (let d = 1; d <= c.mdays(Y, m); d++) { const ds = c.iso(Y, m, d); if (c.inStaff(w, ds) && !c.cellOf(D, w.id, ds) && !c.isHoliday(D, ds)) days.push(ds); }
  const rank = ds => c.dayType(D, ds) === "R" ? 0 : new Date(ds + "T12:00").getDay() === 6 ? 1 : 2;
  days.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)); for (const ds of days.slice(0, n)) put(w, ds, code);
}
function year(w, code, delta) {          // по рабочим дням календаря, delta[m] — на сколько смен больше или меньше в месяце m
  for (let m = 1; m <= 12; m++) { let days = 0; for (let d = 1; d <= c.mdays(Y, m); d++) { const ds = c.iso(Y, m, d); if (c.dayType(D, ds) === "R" && c.inStaff(w, ds) && !c.cellOf(D, w.id, ds)) days++; } fill(w, m, days + ((delta || {})[m] || 0), code); }
}

// --- Kafe: смены по 8 часов
year(worker("Əliyev Kamran", "1. Norma üzrə işləyir", "Kafe"), "1", { 12: -1 });
year(worker("Həsənova Leyla", "2. Yayda çox, payızda az", "Kafe"), "2", { 6: 3, 7: 3, 8: 3, 9: -3, 10: -3, 11: -3, 12: -1 });
year(worker("Məmmədov Rəşad", "3. Artıq saat yığılıb", "Kafe"), "1", { 2: 1, 4: 1, 6: 1, 8: 1, 9: 1, 11: 1 });
year(worker("Quliyeva Aysel", "4. Normadan az işləyib", "Kafe"), "2", { 1: -1, 3: -1, 5: -1, 7: -1, 10: -1 });
let w = worker("İbrahimov Tural", "5. Məzuniyyətdə olub", "Kafe"); mark(w, "2026-07-06", "2026-07-19", "M"); year(w, "1", { 12: -1 });
w = worker("Nəbiyeva Günel", "6. Xəstəlik və işə gəlməmə", "Kafe"); mark(w, "2026-04-13", "2026-04-17", "X"); mark(w, "2026-09-10", "2026-09-10", "O"); mark(w, "2026-10-14", "2026-10-14", "N"); year(w, "2", { 12: -1 });
w = worker("Səfərov Elçin", "7. Bayram günləri işləyir", "Kafe"); for (const ds of ["2026-01-01", "2026-01-02", "2026-03-20", "2026-03-21", "2026-05-28", "2026-11-08", "2026-11-09", "2026-12-31"]) put(w, ds, "7"); year(w, "7");
w = worker("Kərimli Nigar", "8. Yarım ştat (0,5)", "Kafe", { rate: 0.5 }); for (let m = 1; m <= 12; m++) fill(w, m, Math.floor(workdays(m) / 2) + (m === 1 || m === 7 ? 1 : 0), "1");
year(worker("Babayev Orxan", "9. Sentyabrda işə qəbul olunub", "Kafe", { hire: "2026-09-01" }), "2", { 12: -1 });
year(worker("Rzayeva Sevda", "10. Dekabrda işdən çıxır", "Kafe", { leave: "2026-12-15" }), "1", { 8: 1, 10: 1 });
// --- Mağaza 24 saat: три смены по 8 часов — дневная, вечерняя, ночная
year(worker("Abbasov Vüqar", "11. Gündüz növbəsi 08–16", "Mağaza 24 saat"), "A", { 12: -1 });
year(worker("Hüseynova Aytən", "12. Axşam növbəsi 16–00", "Mağaza 24 saat"), "B", { 12: -1 });
year(worker("Qasımov Samir", "13. Gecə növbəsi 00–08", "Mağaza 24 saat"), "C", { 12: -1 });

const bad = c.validate(D); if (bad.length) throw new Error("данные не проходят проверку: " + bad.join(", "));
let viol = 0; for (const x of D.staff) for (let m = 1; m <= 12; m++) for (let d = 1; d <= c.mdays(Y, m); d++) viol += c.violations(D, x, c.iso(Y, m, d)).length;
if (viol) throw new Error("в демо есть нарушения отдыха или длины дня: " + viol);
fs.writeFileSync(path.join(__dirname, "../dist/demo-2026.json"), JSON.stringify({ app: "shift-planner", v: c.VERSION, saved: "2026-12-22T09:00:00.000Z", D }, null, 1));
if (process.argv.includes("--table")) for (const x of D.staff) {
  const b = c.yearBalance(D, x, Y), ot = c.overtime(D, x, Y, 12), reg = c.shiftRegime(D, x.outlet, Y, 12), np = c.nightPay(D, x, Y, 12, reg), s = c.monthStat(D, x, Y, 12), n = c.monthStat(D, x, Y, 11), npn = c.nightPay(D, x, Y, 11);
  console.log(x.id, "| год", b.hours, "норма", b.yearNorm, "осталось", b.left, "вычет", b.ded.hours, "| по ноябрь", c.r2(b.months.slice(0, 11).reduce((a, q) => a + (q.diff || 0), 0)), "| дек: норма", s.norm, "часы", s.hours, "cal", s.cal, "paid", s.paid, "ot", ot ? ot.over + "/" + ot.holOver + "/" + ot.pay : "-", "ночь", JSON.stringify(np), "итого", c.payTotal(s, np, ot), "| ноя: hol", n.hol, "итого", c.payTotal(n, npn, null), "paid", n.paid);
}
