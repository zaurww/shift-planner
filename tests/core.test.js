"use strict";
// Тесты расчётного ядра. Запуск: node --test tests/   (или python tests/run.py — вместе со сборкой и проверкой экрана)
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const c = require("../src/core.js");
const CAL = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/calendars.json"), "utf8"));
const base = () => { const D = c.emptyData(); for (const [y, v] of Object.entries(CAL)) D.cal[y] = { hol: v.hol, mourn: v.mourn, off: v.off }; D.outlets = [{ name: "A", min: 0 }];
  D.shifts = [["1","07:00","15:30",30],["2","08:00","16:30",30],["7","15:00","23:30",30],["N","20:00","08:00",60]].map(x => ({ code: x[0], start: x[1], end: x[2], brk: x[3] }));
  D.staff = [{ id: 1, name: "Əliyev Maqsud", pos: "", outlet: "A", hire: "", leave: "", rate: 1, week: 40, minor: false }]; return D; };
const put = (D, id, ds, code, extra) => { D.cells[id + "|" + ds] = Object.assign(c.makeCell(D.shifts.find(s => s.code === code)), extra || {}); };

test("календари: норма года совпадает с официальной цифрой", () => {
  const D = base();
  for (const [y, v] of Object.entries(CAL)) assert.strictEqual(c.yearNorm(D, +y).reduce((a, b) => a + b, 0), v.check, "год " + y);
  assert.deepStrictEqual(c.yearNorm(D, 2026), [151, 160, 111, 176, 134, 159, 184, 168, 176, 176, 152, 175]);
});
test("сверка с Excel-моделью: симуляция I квартала 2026", () => {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/q1_2026.json"), "utf8")), D = c.migrate(fx.D), skip = new Set(fx.skipped.map(k => +k.split("|")[0]));
  assert.deepStrictEqual(c.validate(D), []);
  const r1 = v => Math.round(v * 10) / 10; let checked = 0;
  for (const w of D.staff) { if (skip.has(w.id)) continue;
    let n = 0, h = 0, v = 0, ni = 0, ho = 0;
    for (let m = 1; m <= 3; m++) { const s = c.monthStat(D, w, 2026, m); n += s.norm; h += s.hours; ni += s.night; ho += s.hol; for (let d = 1; d <= c.mdays(2026, m); d++) v += c.violations(D, w, c.iso(2026, m, d)).length; }
    assert.deepStrictEqual([r1(n), r1(h), v, r1(ni), r1(ho)], fx.expected[w.id], "работник " + w.id); checked++; }
  assert.strictEqual(checked, 33);
});
test("смена: часы, переход через полночь, ночные, праздничные", () => {
  const D = base(), w = D.staff[0];
  assert.strictEqual(c.work(c.makeCell(D.shifts[0])).hours, 8);
  put(D, 1, "2026-12-30", "N");                      // 20:00–08:00, 31.12 — праздник
  const s = c.monthStat(D, w, 2026, 12);
  assert.strictEqual(s.hours, 11); assert.strictEqual(s.night, 8); assert.strictEqual(s.hol, r(11 * 8 / 12));
  function r(x) { return Math.round(x * 100) / 100; }
});
test("нарушения: отдых меньше 12 ч, больше 12 ч за день, ночь до 18 лет", () => {
  const D = base(), w = D.staff[0];
  put(D, 1, "2026-10-10", "7"); put(D, 1, "2026-10-11", "2");
  const v = c.violations(D, w, "2026-10-11"); assert.strictEqual(v.length, 1); assert.strictEqual(v[0].kind, "rest"); assert.strictEqual(v[0].rest, 8.5);
  put(D, 1, "2026-10-20", "2", { e: "22:00" }); assert.strictEqual(c.violations(D, w, "2026-10-20")[0].kind, "long");
  w.minor = true; assert.ok(c.violations(D, w, "2026-10-10").some(x => x.kind === "minor"));
});
test("защита прошлого: изменение смены в настройках не меняет поставленные ячейки", () => {
  const D = base(), w = D.staff[0]; put(D, 1, "2026-10-05", "1");
  const before = c.monthStat(D, w, 2026, 10);
  D.shifts[0].start = "10:00"; D.shifts[0].end = "14:00"; D.shifts[0].brk = 0; D.shifts.splice(1, 3);
  assert.deepStrictEqual(c.monthStat(D, w, 2026, 10), before);
  put(D, 1, "2026-10-06", "1"); assert.strictEqual(c.monthStat(D, w, 2026, 10).hours, 12);     // новая постановка — уже 4 ч
});
test("закрытый месяц: итоги не меняются от ставки, календаря и дат", () => {
  const D = base(), w = D.staff[0]; put(D, 1, "2026-11-09", "1");
  const before = c.monthStatLive(D, w, 2026, 11); c.closeMonth(D, 2026, 11); assert.ok(c.isClosed(D, 2026, 11));
  w.rate = 0.5; w.week = 36; D.cal[2026].hol = [];
  assert.deepStrictEqual(c.monthStat(D, w, 2026, 11), before);
  assert.notDeepStrictEqual(c.monthStatLive(D, w, 2026, 11), before);
  assert.ok(c.workerHasData(D, 1));
  c.openMonth(D, 2026, 11); assert.ok(!c.isClosed(D, 2026, 11)); assert.strictEqual(c.monthStat(D, w, 2026, 11).hol, 0);
});
test("норма: приём, увольнение, отпуск, полставки, 36 часов", () => {
  const D = base(), w = D.staff[0];
  assert.strictEqual(c.monthStat(D, w, 2026, 12).norm, 175);
  w.leave = "2026-12-20"; assert.strictEqual(c.monthStat(D, w, 2026, 12).norm, 112);
  D.cells["1|2026-12-07"] = { a: "M" }; assert.strictEqual(c.monthStat(D, w, 2026, 12).norm, 104);
  w.rate = 0.5; assert.strictEqual(c.monthStat(D, w, 2026, 12).norm, 52);
  w.rate = 1; w.leave = ""; w.week = 36; delete D.cells["1|2026-12-07"]; assert.strictEqual(c.monthStat(D, w, 2026, 12).norm, c.r2(22 * 7.2));
});
test("учётный период: месяц, квартал, полугодие, год; сверхурочные", () => {
  const D = base(), w = D.staff[0];
  for (const [p, months, settle] of [[1, [10], [1,2,3,4,5,6,7,8,9,10,11,12]], [3, [10, 11, 12], [3, 6, 9, 12]], [6, [7,8,9,10,11,12], [6, 12]], [12, [1,2,3,4,5,6,7,8,9,10,11,12], [12]]]) {
    D.period = p; assert.deepStrictEqual(c.periodMonths(D, 10), months);
    assert.deepStrictEqual([1,2,3,4,5,6,7,8,9,10,11,12].filter(m => c.overtime(D, w, 2026, m)), settle);
  }
  D.period = 1; for (let d = 1; d <= 30; d++) if (d !== 8 && d !== 9) put(D, 1, c.iso(2026, 11, d), "1");      // 28 смен × 8 = 224 при норме 152
  const o = c.overtime(D, w, 2026, 11); assert.strictEqual(o.over, 72); assert.strictEqual(o.holOver, 0); assert.strictEqual(o.pay, 72);
  put(D, 1, "2026-11-08", "1"); put(D, 1, "2026-11-09", "1");                                                   // + 16 праздничных часов сверх нормы
  const o2 = c.overtime(D, w, 2026, 11); assert.strictEqual(o2.over, 88); assert.strictEqual(o2.holOver, 16); assert.strictEqual(o2.pay, 72);
  w.leave = "2026-11-30"; D.period = 3; assert.ok(c.overtime(D, w, 2026, 11)); assert.strictEqual(c.overtime(D, w, 2026, 12), null);
});
test("проверки ввода: дубликаты, пустые значения, даты, пределы", () => {
  const D = base(); D.staff.push({ id: 2, name: "Həsənova Aygün", pos: "", outlet: "A", hire: "", leave: "", rate: 1, week: 40, minor: false }); D.outlets.push({ name: "Sahil", min: 0 });
  assert.strictEqual(c.checkWorker(D, 1, "name", "  əliyev   MAQSUD "), "dupWorker");
  assert.strictEqual(c.checkWorker(D, 1, "name", "İsmayılova Leyla"), null);
  assert.strictEqual(c.checkWorker(D, 1, "name", "   "), "empty");
  assert.strictEqual(c.checkOutlet(D, 1, "name", " a "), "dupName");
  assert.strictEqual(c.checkShift(D, 1, "code", "1"), "dupCode"); assert.strictEqual(c.checkShift(D, 1, "code", "n"), "dupCode"); assert.strictEqual(c.checkShift(D, 1, "code", ""), "empty"); assert.strictEqual(c.checkShift(D, 1, "code", "ABCD"), "codeLong");
  assert.strictEqual(c.checkShift(D, 0, "end", "07:00"), "time"); assert.strictEqual(c.checkShift(D, 0, "end", "25:00"), "time"); assert.strictEqual(c.checkShift(D, 0, "end", "22:00"), "tooLong"); assert.strictEqual(c.checkShift(D, 0, "end", "16:00"), null);
  assert.strictEqual(c.checkShift(D, 0, "brk", 500), "brk"); assert.strictEqual(c.checkShift(D, 0, "brk", ""), "brk");
  assert.strictEqual(c.checkWorker(D, 0, "rate", 0), "rate"); assert.strictEqual(c.checkWorker(D, 0, "rate", 1.5), "rate"); assert.strictEqual(c.checkWorker(D, 0, "rate", 0.5), null);
  D.staff[0].hire = "2026-03-01"; assert.strictEqual(c.checkWorker(D, 0, "leave", "2026-02-01"), "dates"); assert.strictEqual(c.checkWorker(D, 0, "leave", "2026-02-30"), "date");
  put(D, 1, "2026-10-05", "1"); assert.strictEqual(c.checkWorker(D, 0, "leave", "2026-10-01"), "cellsAfter"); assert.strictEqual(c.checkWorker(D, 0, "hire", "2026-11-01"), "cellsBefore"); assert.strictEqual(c.checkWorker(D, 0, "leave", "2026-10-05"), null);
  assert.strictEqual(c.checkGeneral("minRest", 8), "minRest"); assert.strictEqual(c.checkGeneral("maxDay", 14), "maxDay"); assert.strictEqual(c.checkGeneral("period", 4), "range"); assert.strictEqual(c.checkGeneral("period", 6), null);
  assert.deepStrictEqual(c.parseDm("1.01, 20.1; 1.01", 2027), { list: ["01-01", "01-20"], bad: [] });
  assert.deepStrictEqual(c.parseDm("30.02, abc, 5.13", 2027).bad, ["30.02", "abc", "5.13"]);
});
test("файл данных: перевод с версии 1 и отказ от испорченного", () => {
  const v1 = { app: "old-shift-app", D: { org: "X", period: 3, minRest: 12, maxDay: 12, outlets: [{ name: "A", min: 0 }], shifts: [{ code: "1", start: "07:00", end: "15:30", brk: 30 }],
    staff: [{ id: 6, name: "W", pos: "", outlet: "A" }], cells: { "6|2026-10-01": { c: "1" }, "6|2026-10-02": { c: "M" }, "6|2026-10-03": { c: "1", e: "17:00" }, "6|2026-10-04": { c: "zz" } }, cal: {} } };
  const D = c.migrate(v1); assert.strictEqual(D.v, 2); assert.deepStrictEqual(c.validate(D), []);
  assert.deepStrictEqual(D.cells["6|2026-10-01"], { c: "1", ps: "07:00", pe: "15:30", b: 30 }); assert.deepStrictEqual(D.cells["6|2026-10-02"], { a: "M" }); assert.strictEqual(D.cells["6|2026-10-03"].e, "17:00"); assert.ok(!D.cells["6|2026-10-04"]);
  assert.strictEqual(c.migrate({ hello: 1 }), null); assert.strictEqual(c.migrate(null), null); assert.strictEqual(c.migrate(Object.assign(c.emptyData(), { v: 99 })), null);
  const bad = c.migrate(v1); bad.cells["99|2026-10-01"] = { a: "M" }; bad.cells["6|2026-13-01"] = { a: "M" }; bad.cells["6|2026-10-09"] = { c: "1", ps: "7", pe: "15:30" }; bad.staff.push(Object.assign({}, bad.staff[0]));
  assert.strictEqual(c.validate(bad).length, 4);
});
