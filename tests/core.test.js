"use strict";
// Тесты расчётного ядра. Запуск: node --test tests/   (или python tests/run.py — вместе со сборкой и проверкой экрана)
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const c = require("../src/core.js");
const CAL = JSON.parse(fs.readFileSync(path.join(__dirname, "../src/calendars.json"), "utf8"));
const base = () => { const D = c.emptyData(); for (const [y, v] of Object.entries(CAL)) D.cal[y] = { hol: v.hol, mourn: v.mourn, off: v.off }; D.outlets = [{ name: "A", min: 0 }];
  D.shifts = [["1","07:00","15:30",30],["2","08:00","16:30",30],["7","15:00","23:30",30],["N","20:00","08:00",60]].map(x => ({ code: x[0], start: x[1], end: x[2], brk: x[3] }));
  D.staff = [{ id: 1, name: "Əliyev Maqsud", pos: "", outlet: "A", hire: "", leave: "", rate: 1, week: 40, minor: false }]; return D; };
const put = (D, id, ds, code, extra) => { D.cells[id + "|" + ds] = Object.assign(c.makeCell(D.shifts.find(s => s.code === code)), extra || {}); };

test("файл для другой организации: правила, смены, точки и календарь остаются; работников, графика, закрытых месяцев и кода нет; исходные данные не тронуты", () => {
  const D = base(); D.org = "Первая"; D.period = 12; D.maxDay = 11; put(D, 1, "2026-10-01", "1"); c.closeMonth(D, 2026, 10); D.lock = { salt: "ab", check: "x", sig: {} };
  const before = JSON.stringify(D), n = c.blankCopy(D);
  assert.strictEqual(JSON.stringify(D), before); assert.deepStrictEqual(c.validate(n), []);
  assert.deepStrictEqual([n.org, n.staff, n.cells, n.frozen, n.lock], ["", [], {}, {}, null]);
  assert.deepStrictEqual([n.period, n.maxDay, n.minRest, n.shifts, n.outlets, n.cal], [12, 11, D.minRest, D.shifts, D.outlets, D.cal]);
  n.shifts[0].start = "06:00"; n.cal["2026"].hol.push("12-30"); assert.strictEqual(JSON.stringify(D), before);   // копия не связана с исходными данными
});
test("календари: норма года совпадает с официальной цифрой", () => {
  const D = base();
  for (const [y, v] of Object.entries(CAL)) assert.strictEqual(c.yearNorm(D, +y).reduce((a, b) => a + b, 0), v.check, "год " + y);
  assert.deepStrictEqual(c.yearNorm(D, 2026), [151, 160, 111, 176, 134, 159, 184, 168, 176, 176, 152, 175]);
  assert.deepStrictEqual(c.yearNorm(D, 2027), [143, 160, 119, 176, 135, 158, 176, 176, 176, 168, 160, 175]);
  let days = 0; for (let m = 1; m <= 12; m++) for (let d = 1; d <= c.mdays(2027, m); d++) if (c.dayType(D, c.iso(2027, m, d)) === "R") days++;
  assert.strictEqual(days, 241);         // рабочих дней в 2027 году по решению Коллегии
});
test("сверка с Excel-моделью: симуляция I квартала 2026", () => {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/q1_2026.json"), "utf8")), D = c.migrate(fx.D), skip = new Set(fx.skipped.map(k => +k.split("|")[0]));
  assert.deepStrictEqual(c.validate(D), []);
  const r1 = v => Math.round(v * 10) / 10; let checked = 0;
  for (const w of D.staff) { if (skip.has(w.id)) continue;
    let n = 0, h = 0, v = 0, ni = 0, ho = 0, mh = 0;
    for (let m = 1; m <= 3; m++) { const s = c.monthStat(D, w, 2026, m); n += s.norm; h += s.hours; ni += s.night; ho += s.hol; for (let d = 1; d <= c.mdays(2026, m); d++) for (const x of c.violations(D, w, c.iso(2026, m, d))) if (x.kind === "minorHol") mh++; else v++; }   // запрета работы в праздник до 18 лет в Excel-модели нет: он считается отдельно
    assert.strictEqual(mh, w.id === 20 ? 6 : 0, "праздники до 18 лет, работник " + w.id);   // единственный работник до 18 лет в контрольных данных: 6 смен в праздничные дни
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

test("до 18 лет: ночь с 20:00 до 07:00 и запрет работы в праздник (ст. 254)", () => {
  const D = base(), w = D.staff[0], kinds = ds => c.violations(D, w, ds).map(x => x.kind).join();
  D.shifts.push({ code: "D", start: "10:00", end: "21:00", brk: 60 }, { code: "E", start: "06:00", end: "14:00", brk: 0 }, { code: "G", start: "09:00", end: "18:00", brk: 60 });
  assert.strictEqual(c.minorNight(c.work(c.makeCell(D.shifts[4]))), 1); assert.strictEqual(c.minorNight(c.work(c.makeCell(D.shifts[5]))), 1);   // 20:00–21:00 и 06:00–07:00
  assert.strictEqual(c.minorNight(c.work(c.makeCell(D.shifts[3]))), 11); assert.strictEqual(c.minorNight(c.work(c.makeCell(D.shifts[6]))), 0);   // 20:00–08:00 → 11 ч; 09:00–18:00 → 0
  put(D, 1, "2026-10-13", "D"); put(D, 1, "2026-10-15", "E"); put(D, 1, "2026-10-17", "G");
  put(D, 1, "2026-11-09", "G"); put(D, 1, "2026-11-06", "G"); put(D, 1, "2026-12-30", "N");   // 9 ноября — праздник; ночь с 30 на 31 декабря переходит в праздник
  for (const ds of ["2026-10-13", "2026-10-15", "2026-10-17", "2026-11-09", "2026-11-06"]) assert.strictEqual(kinds(ds), "", "взрослому можно: " + ds);
  w.minor = true;
  assert.strictEqual(kinds("2026-10-13"), "minor"); assert.strictEqual(c.violations(D, w, "2026-10-13")[0].night, 1); assert.strictEqual(kinds("2026-10-15"), "minor");
  assert.strictEqual(kinds("2026-10-17"), ""); assert.strictEqual(kinds("2026-11-06"), "");   // днём в будни и накануне праздника — можно
  assert.strictEqual(kinds("2026-11-09"), "minorHol"); assert.strictEqual(kinds("2026-12-30"), "minor,minorHol");
  assert.strictEqual(c.monthStat(D, w, 2026, 10).night, 0);   // ночные часы для оплаты по-прежнему 22:00–06:00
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
  const before = Object.assign(c.monthStatLive(D, w, 2026, 11), c.nightPayLive(D, w, 2026, 11)); c.closeMonth(D, 2026, 11); assert.ok(c.isClosed(D, 2026, 11));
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
  const D = c.migrate(v1); assert.strictEqual(D.v, 5); assert.deepStrictEqual(c.validate(D), []);
  assert.deepStrictEqual(D.cells["6|2026-10-01"], { c: "1", ps: "07:00", pe: "15:30", b: 30 }); assert.deepStrictEqual(D.cells["6|2026-10-02"], { a: "M" }); assert.strictEqual(D.cells["6|2026-10-03"].e, "17:00"); assert.ok(!D.cells["6|2026-10-04"]);
  assert.strictEqual(c.migrate({ hello: 1 }), null); assert.strictEqual(c.migrate(null), null); assert.strictEqual(c.migrate(Object.assign(c.emptyData(), { v: 99 })), null);
  const bad = c.migrate(v1); bad.cells["99|2026-10-01"] = { a: "M" }; bad.cells["6|2026-13-01"] = { a: "M" }; bad.cells["6|2026-10-09"] = { c: "1", ps: "7", pe: "15:30" }; bad.staff.push(Object.assign({}, bad.staff[0]));
  assert.strictEqual(c.validate(bad).length, 4);
});
test("быстрый ввод: повтор дней до конца месяца", () => {
  const D = base(); put(D, 1, "2026-12-01", "1"); put(D, 1, "2026-12-02", "2");                                    // образец: 1, 2, выходной
  put(D, 1, "2026-12-06", "7"); D.cells["1|2026-12-07"] = { a: "M" }; put(D, 1, "2026-12-08", "7", { e: "23:45" });
  D.shifts[0].start = "06:00";                                                                                     // время берётся из справочника на сегодня
  const r = c.repeatDays(D, [1], "2026-12-01", "2026-12-03"), at = ds => r.list.find(x => x.ds === ds);
  assert.strictEqual(r.lost, 0); assert.ok(!at("2026-12-03")); assert.strictEqual(at("2026-12-04").cell.ps, "06:00"); assert.strictEqual(at("2026-12-05").cell.c, "2");
  assert.strictEqual(at("2026-12-06").cell, null);                                                                 // выходной по образцу снимает стоявшую смену
  assert.ok(!at("2026-12-07") && !at("2026-12-08"));                                                               // отпуск и фактическое время не трогаются
  assert.ok(!at("2026-12-09")); assert.strictEqual(at("2026-12-31").cell.c, "1"); assert.ok(r.list.every(x => x.ds > "2026-12-03" && x.ds <= "2026-12-31"));
  assert.deepStrictEqual(Object.keys(at("2026-12-04").cell).sort(), ["b", "c", "pe", "ps"]);
  D.shifts.splice(1, 1); const r2 = c.repeatDays(D, [1], "2026-12-01", "2026-12-03");                             // смены «2» больше нет в справочнике
  assert.strictEqual(r2.lost, 8); assert.ok(!r2.list.some(x => x.ds === "2026-12-05"));
});
test("быстрый ввод: копия прошлого месяца по дням недели, только в пустые ячейки", () => {
  const D = base(), w = D.staff[0]; D.staff.push({ id: 2, name: "B", pos: "", outlet: "A", hire: "2026-12-10", leave: "", rate: 1, week: 40, minor: false });
  for (let d = 1; d <= 30; d++) { const wd = new Date(2026, 10, d).getDay(); if (wd === 1 || wd === 3) { put(D, 1, c.iso(2026, 11, d), "1", { e: "18:00" }); put(D, 2, c.iso(2026, 11, d), "2"); } }
  D.cells["1|2026-11-24"] = { a: "X" };                                                                             // вторник: больничный не копируется
  put(D, 1, "2026-12-02", "7");                                                                                     // среда уже занята
  const r = c.copyMonth(D, 2026, 12), mine = r.list.filter(x => x.id === 1), wdOf = ds => new Date(2026, 11, +ds.slice(8)).getDay();
  assert.ok(mine.every(x => [1, 3].includes(wdOf(x.ds)) && x.cell.c === "1" && !x.cell.e));
  assert.deepStrictEqual(mine.map(x => +x.ds.slice(8)), [7, 9, 14, 16, 21, 23, 28, 30]);                            // включая 30-е (минус 5 недель); 2-е занято
  assert.ok(r.list.filter(x => x.id === 2).every(x => x.ds >= "2026-12-10") && r.list.some(x => x.id === 2));       // до приёма не ставится
  for (const x of r.list) D.cells[x.id + "|" + x.ds] = x.cell;
  assert.strictEqual(c.copyMonth(D, 2026, 12).list.length, 0);                                                      // повторная копия ничего не меняет
  for (const k of Object.keys(D.cells)) if (k.includes("|2026-12")) delete D.cells[k];
  D.shifts.shift(); const r3 = c.copyMonth(D, 2026, 12); assert.strictEqual(r3.lost, 9); assert.ok(r3.list.every(x => x.id === 2));
  c.closeMonth(D, 2026, 12); assert.strictEqual(c.copyMonth(D, 2026, 12).list.length, 0);
  void w;
});
test("подпись: SHA-256 и HMAC совпадают с эталоном", () => {
  const crypto = require("crypto");
  for (const s of ["", "abc", "Əliyev Maqsud — график", "x".repeat(55), "x".repeat(56), "x".repeat(64), "я".repeat(1000)]) {
    assert.strictEqual(c.sha256(s), crypto.createHash("sha256").update(s, "utf8").digest("hex"));
    for (const k of ["k", "0".repeat(64), "длинный ключ ".repeat(10)]) assert.strictEqual(c.hmac(k, s), crypto.createHmac("sha256", k).update(s, "utf8").digest("hex"));
  }
});
test("код проверяющего: закрытие и открытие только с кодом, подпись ловит изменения в обход программы", () => {
  const D = base(); put(D, 1, "2026-10-05", "1"); put(D, 1, "2026-11-09", "1"); put(D, 1, "2026-12-01", "1");
  assert.strictEqual(c.checkCode("123"), "code"); assert.strictEqual(c.checkCode("   12   "), "code"); assert.strictEqual(c.checkCode("x".repeat(33)), "code"); assert.strictEqual(c.checkCode("1234"), null);
  assert.strictEqual(c.closeMonth(D, 2026, 10), true);                                                              // кода нет — как раньше
  const key = c.setLock(D, " sirr-2026 ", "a1b2c3d4e5f60718"); assert.deepStrictEqual(c.validate(D), []);
  assert.ok(!JSON.stringify(D).includes("sirr")); assert.deepStrictEqual(Object.keys(D.lock.months), ["2026-10"]);  // сам код не хранится; закрытый месяц подписан
  assert.strictEqual(c.codeKey(D, "sirr-2026"), key); assert.strictEqual(c.codeKey(D, "sirr-2027"), null);
  assert.strictEqual(c.closeMonth(D, 2026, 11), false); assert.strictEqual(c.closeMonth(D, 2026, 11, "0".repeat(64)), false); assert.ok(!c.isClosed(D, 2026, 11));
  assert.strictEqual(c.openMonth(D, 2026, 10), false); assert.ok(c.isClosed(D, 2026, 10));
  assert.strictEqual(c.closeMonth(D, 2026, 11, key), true); assert.deepStrictEqual(c.verifyLock(D, key), []);
  const D2 = c.migrate(JSON.parse(JSON.stringify({ D }))); assert.deepStrictEqual(c.validate(D2), []); assert.deepStrictEqual(c.verifyLock(D2, key), []);   // запись в файл и чтение подпись не ломают
  const kinds = fn => { const X = JSON.parse(JSON.stringify(D)); fn(X); return c.verifyLock(X, key).map(x => (x.mk || "") + ":" + x.kind).join(); };
  assert.strictEqual(kinds(X => { X.cells["1|2026-11-09"].pe = "14:00"; }), "2026-11:changed");
  assert.strictEqual(kinds(X => { X.cells["1|2026-11-10"] = { a: "M" }; }), "2026-11:changed");
  assert.strictEqual(kinds(X => { delete X.cells["1|2026-10-05"]; }), "2026-10:changed");
  assert.strictEqual(kinds(X => { X.frozen["2026-11"]["1"].hours = 1; }), "2026-11:changed");
  assert.strictEqual(kinds(X => { delete X.frozen["2026-11"]; }), "2026-11:opened");
  assert.strictEqual(kinds(X => { delete X.frozen["2026-11"]; delete X.lock.months["2026-11"]; }), ":list");
  assert.strictEqual(kinds(X => { X.frozen["2026-12"] = X.frozen["2026-11"]; }), "2026-12:unsigned");
  assert.strictEqual(kinds(X => { X.cells["1|2026-12-01"].pe = "14:00"; X.staff[0].rate = 0.5; }), "");            // открытый месяц и настройки подписью не охвачены
  const T = JSON.parse(JSON.stringify(D)); T.cells["1|2026-11-09"].pe = "14:00";                                    // смена кода не узаконивает изменённый месяц
  const k2 = c.setLock(T, "yeni-kod", "ffeeddccbbaa0099", c.verifyLock(T, key).filter(x => x.mk).map(x => x.mk));
  assert.strictEqual(c.codeKey(T, "sirr-2026"), null); assert.strictEqual(c.verifyLock(T, k2).map(x => x.mk + ":" + x.kind).join(), "2026-11:unsigned");
  assert.strictEqual(c.openMonth(D, 2026, 11, key), true); assert.ok(!D.lock.months["2026-11"]); assert.deepStrictEqual(c.verifyLock(D, key), []);
  const bad = JSON.parse(JSON.stringify(D)); bad.lock.check = "zz"; assert.deepStrictEqual(c.validate(bad), ["lock"]);
});
test("код проверяющего: возврат копии дня не трогает месяцы, закрытые кодом", () => {
  const D = base(); put(D, 1, "2026-11-09", "1"); put(D, 1, "2026-12-01", "1");
  const old = JSON.parse(JSON.stringify(D)); old.cells["1|2026-11-10"] = c.makeCell(D.shifts[1]); old.cells["1|2026-12-02"] = c.makeCell(D.shifts[1]); old.org = "Прежнее";
  const key = c.setLock(D, "sirr-2026", "a1b2c3d4e5f60718"); c.closeMonth(D, 2026, 11, key); put(D, 1, "2026-12-03", "1");
  const n = c.keepLocked(D, JSON.parse(JSON.stringify(old)));
  assert.deepStrictEqual(c.validate(n), []); assert.deepStrictEqual(c.verifyLock(n, key), []); assert.ok(c.isClosed(n, 2026, 11) && !n.cells["1|2026-11-10"]);
  assert.strictEqual(n.org, "Прежнее"); assert.ok(n.cells["1|2026-12-02"] && !n.cells["1|2026-12-03"]);           // остальное вернулось
  D.staff.push({ id: 5, name: "Yeni", pos: "", outlet: "A", hire: "", leave: "", rate: 1, week: 40, minor: false }); c.openMonth(D, 2026, 11, key); put(D, 5, "2026-11-11", "1"); c.closeMonth(D, 2026, 11, key);
  assert.notDeepStrictEqual(c.validate(c.keepLocked(D, JSON.parse(JSON.stringify(old)))), []);                      // в копии нет работника закрытого месяца — экран откажет
  const plain = base(); assert.strictEqual(c.keepLocked(plain, JSON.parse(JSON.stringify(D))).lock, null);
});
test("файл данных: перевод с версий 2 и 3", () => {
  const D0 = base(); put(D0, 1, "2026-11-09", "1"); c.closeMonth(D0, 2026, 11); const v2 = JSON.parse(JSON.stringify(D0)); v2.v = 2; delete v2.lock;
  const D = c.migrate({ app: "shift-planner", v: 2, D: v2 });
  assert.strictEqual(D.v, 5); assert.strictEqual(D.lock, null); assert.deepStrictEqual(c.validate(D), []);
  assert.deepStrictEqual(D.cells, v2.cells); assert.deepStrictEqual(D.frozen, v2.frozen); assert.deepStrictEqual(D.staff, v2.staff);
  assert.strictEqual(c.openMonth(D, 2026, 11), true);
});
test("вставка из Excel в таблицу работников: столбцы по порядку, новые строки, всё или ничего", () => {
  const D = base(); D.outlets.push({ name: "Sahil", min: 0 }); put(D, 1, "2026-10-05", "1");
  assert.strictEqual(c.parseDate("8.12.2026"), "2026-12-08"); assert.strictEqual(c.parseDate("08/12/2026"), "2026-12-08"); assert.strictEqual(c.parseDate("2026-12-8"), "2026-12-08"); assert.strictEqual(c.parseDate(" "), ""); assert.strictEqual(c.parseDate("31.02.2026"), null); assert.strictEqual(c.parseDate("8.12.26"), null); assert.strictEqual(c.parseDate("декабрь"), null);
  const before = JSON.stringify(D);
  let r = c.pasteStaff(D, 0, "name", "1\tƏliyev Maqsud\tBarista\t sahil \t01.09.2026\t\t0,5\t36\tbəli\r\n2\tHəsənova   Aygün\tKassir\r\n\r\n3\tMəmmədov Rauf\t\tA\t2026-12-01\t31.12.2026\t\t\txeyr\n");
  assert.strictEqual(JSON.stringify(D), before);                                                                     // сами данные функция не меняет
  assert.deepStrictEqual([r.rows, r.added], [3, 2]);
  assert.deepStrictEqual(r.staff[0], { id: 1, name: "Əliyev Maqsud", pos: "Barista", outlet: "Sahil", hire: "2026-09-01", leave: "", rate: 0.5, week: 36, minor: true });
  assert.deepStrictEqual(r.staff[1], { id: 2, name: "Həsənova Aygün", pos: "Kassir", outlet: "Sahil", hire: "", leave: "", rate: 1, week: 40, minor: false });   // точка не указана — как у строки выше
  assert.deepStrictEqual(r.staff[2], { id: 3, name: "Məmmədov Rauf", pos: "", outlet: "A", hire: "2026-12-01", leave: "2026-12-31", rate: 1, week: 40, minor: false });
  r = c.pasteStaff(D, 0, "pos", "Menecer\tSahil"); assert.deepStrictEqual([r.staff[0].name, r.staff[0].pos, r.staff[0].outlet, r.added], ["Əliyev Maqsud", "Menecer", "Sahil", 0]);
  r = c.pasteStaff(D, 0, "hire", "05.10.2026\t30.11.2026"); assert.deepStrictEqual([r.staff[0].hire, r.staff[0].leave], ["2026-10-05", "2026-11-30"]);
  const err = (i, f, text) => { const e = c.pasteStaff(D, i, f, text).err; return e && [e.row, e.field, e.code].join(); };
  assert.strictEqual(err(0, "name", "Yeni\tX\tNamelum"), "1,outlet,pasteOutlet");
  assert.strictEqual(err(0, "name", "Yeni\nyeni"), "2,name,dupWorker");
  assert.strictEqual(err(0, "name", "Yeni\n\tBarista"), "2,name,empty");
  assert.strictEqual(err(0, "hire", "06.10.2026"), "1,hire,cellsBefore");                                            // смена 5 октября уже стоит
  assert.strictEqual(err(0, "hire", "1.13.2026"), "1,hire,date");
  assert.strictEqual(err(0, "hire", "01.10.2026\t01.09.2026"), "1,leave,dates");
  assert.strictEqual(err(0, "rate", "2"), "1,rate,rate"); assert.strictEqual(err(0, "week", "38"), "1,week,range"); assert.strictEqual(err(0, "minor", "может быть"), "1,minor,range");
  assert.strictEqual(err(0, "pos", "a\nb"), "2,name,pasteName");                                                    // новая строка без ФИО
  assert.strictEqual(err(0, "week", "40\tbəli\tlишнее"), "1,minor,pasteCols");
  assert.deepStrictEqual(c.pasteStaff(D, 0, "name", " \n\t\n").rows, 0);
  assert.strictEqual(JSON.stringify(D), before);
});

test("время, набранное руками: 24 часа, без AM/PM", () => {
  for (const [a, b] of [["9", "09:00"], ["09", "09:00"], ["9:30", "09:30"], ["9.30", "09:30"], ["9,30", "09:30"], ["9 30", "09:30"], ["930", "09:30"], ["0930", "09:30"], [" 18:05 ", "18:05"], ["23:59", "23:59"], ["0", "00:00"], ["2330", "23:30"]]) assert.strictEqual(c.parseTime(a), b, a);
  for (const a of ["", "24", "24:00", "9:60", "9:3", "12345", "8 pm", "08:00 AM", "abc", "-1", null, undefined]) assert.strictEqual(c.parseTime(a), null, String(a));
});
test("файл данных: есть ли что терять, файл от более новой программы", () => {
  const E = c.emptyData(); assert.strictEqual(c.hasData(E), false); E.cal = { 2026: { hol: [], mourn: [], off: [] } }; assert.strictEqual(c.hasData(E), false);
  for (const fn of [D => D.staff.push({ id: 1 }), D => D.shifts.push({}), D => D.outlets.push({}), D => { D.cells["1|2026-01-01"] = { a: "M" }; }, D => { D.org = "X"; }]) { const D = c.emptyData(); fn(D); assert.strictEqual(c.hasData(D), true); }
  assert.strictEqual(c.fromNewer({ v: c.VERSION + 1, D: { v: c.VERSION + 1 } }), true); assert.strictEqual(c.fromNewer({ D: { v: c.VERSION } }), false); assert.strictEqual(c.fromNewer({ D: {} }), false); assert.strictEqual(c.fromNewer(null), false); assert.strictEqual(c.fromNewer({ hello: 1 }), false);
});
test("неявка без причины: норму не уменьшает, считается отдельно", () => {
  const D = base(), w = D.staff[0];
  D.cells["1|2026-12-07"] = { a: "N" }; D.cells["1|2026-12-08"] = { a: "N" }; D.cells["1|2026-12-09"] = { a: "X" };
  const s = c.monthStat(D, w, 2026, 12); assert.strictEqual(s.norm, 175 - 8); assert.strictEqual(s.miss, 2); assert.strictEqual(s.hours, 0); assert.strictEqual(s.days, 0);
  assert.deepStrictEqual(c.validate(D), []); D.cells["1|2026-12-10"] = { a: "Z" }; assert.strictEqual(c.validate(D).length, 1); delete D.cells["1|2026-12-10"];
  c.closeMonth(D, 2026, 12); assert.strictEqual(c.monthStat(D, w, 2026, 12).miss, 2);
  const v3 = JSON.parse(JSON.stringify(D)); v3.v = 3; delete v3.cells["1|2026-12-07"]; delete v3.cells["1|2026-12-08"];        // файл версии 3 открывается без изменений
  const M = c.migrate({ D: v3 }); assert.strictEqual(M.v, 5); assert.deepStrictEqual(M.cells, v3.cells); assert.deepStrictEqual(M.frozen, v3.frozen);
  const v1 = { D: { shifts: [{ code: "N", start: "20:00", end: "08:00", brk: 60 }], staff: [{ id: 1, name: "W", outlet: "A" }], cells: { "1|2026-10-01": { c: "N" } }, cal: {} } };
  assert.strictEqual(c.migrate(v1).cells["1|2026-10-01"].ps, "20:00");                                                     // в версии 1 «N» — код смены, а не неявка
});

test("баланс за год: часы и разница с нормой по месяцам, незаполненный месяц в итог не входит", () => {
  const D = base(), w = D.staff[0]; put(D, 1, "2026-11-02", "1"); put(D, 1, "2026-12-01", "7"); put(D, 1, "2026-12-02", "7", { e: "23:59" });
  const b = c.yearBalance(D, w, 2026), nov = c.monthStat(D, w, 2026, 11), dec = c.monthStat(D, w, 2026, 12);
  assert.strictEqual(b.months.length, 12); assert.strictEqual(b.months[0].diff, null); assert.ok(b.months[0].norm > 0);
  assert.strictEqual(b.months[10].hours, 8); assert.strictEqual(b.months[10].diff, c.r2(8 - nov.norm));
  assert.strictEqual(b.months[11].hours, dec.hours); assert.strictEqual(b.hours, c.r2(8 + dec.hours)); assert.strictEqual(b.norm, c.r2(nov.norm + dec.norm)); assert.strictEqual(b.diff, c.r2(b.hours - b.norm));
  c.closeMonth(D, 2026, 11); D.staff[0].rate = 0.5; assert.strictEqual(c.yearBalance(D, w, 2026).months[10].norm, nov.norm);   // закрытый месяц не пересчитывается
});
test("баланс: остаток от нормы года", () => {
  const D = base(), w = D.staff[0]; put(D, 1, "2026-11-09", "1"); put(D, 1, "2026-12-01", "1"); D.cells["1|2026-03-02"] = { a: "M" };
  const b = c.yearBalance(D, w, 2026); assert.strictEqual(b.yearNorm, 1922 - 8); assert.strictEqual(b.hours, 16); assert.strictEqual(b.left, 1922 - 8 - 16);
  w.hire = "2026-07-01"; assert.strictEqual(c.yearBalance(D, w, 2026).yearNorm, 184 + 168 + 176 + 176 + 152 + 175);
  w.hire = ""; for (let m = 1; m <= 12; m++) for (let d = 1; d <= c.mdays(2026, m); d++) if (!D.cells["1|" + c.iso(2026, m, d)]) put(D, 1, c.iso(2026, m, d), "1");
  assert.ok(c.yearBalance(D, w, 2026).left < 0);                                                                     // переработка за год — остаток отрицательный
});
test("сравнение номеров версий программы", () => {
  for (const [a, b] of [["1.10.0", "1.9.3"], ["2.0.0", "1.99.99"], ["1.4.1", "1.4.0"], ["1.5", "1.4.9"], ["1.4.0.1", "1.4.0"]]) { assert.strictEqual(c.newerVersion(a, b), true, a); assert.strictEqual(c.newerVersion(b, a), false, a); }
  for (const [a, b] of [["1.4.0", "1.4.0"], ["1.4", "1.4.0"], ["", "1.4.0"], ["abc", "1.0.0"], ["1.x.0", "1.0.0"], ["9.9.9", "undefined"]]) assert.strictEqual(c.newerVersion(a, b), false, a);
});
test("с какого часа можно начинать после вчерашней смены: по фактическому концу", () => {
  const D = base(); assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), null);
  put(D, 1, "2026-10-10", "7"); assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), 11.5);                      // 15:00–23:30 → не раньше 11:30
  put(D, 1, "2026-10-10", "7", { e: "01:00" }); assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), 13);        // по факту до 01:00 → не раньше 13:00
  put(D, 1, "2026-10-10", "1"); assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), 3.5);                       // 07:00–15:30 → с 03:30
  put(D, 1, "2026-10-10", "1", { e: "11:00" }); assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), null);      // ушёл в 11:00 — завтра когда угодно
  put(D, 1, "2026-10-10", "N", { e: "12:30" }); assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), 24.5);      // ночная до 12:30 следующего дня — сегодня нельзя
  D.cells["1|2026-10-10"] = { a: "M" }; assert.strictEqual(c.earliestStart(D, 1, "2026-10-11"), null);
});
test("клавиши отсутствий в графике", () => {
  for (const [k, a] of [["m", "M"], ["M", "M"], ["x", "X"], ["ö", "O"], ["Ö", "O"], ["o", "O"], ["i", "N"], ["İ", "N"], ["I", "N"], ["ı", "N"], ["g", "N"], ["о", "M"], ["О", "M"], ["б", "X"], ["а", "O"], ["Н", "N"]]) assert.strictEqual(c.absKey(k), a, k);
  for (const k of ["1", "z", " ", "", "Enter", "я"]) assert.strictEqual(c.absKey(k), null, k);
  assert.strictEqual(c.absKey("ь", "KeyM"), "M"); assert.strictEqual(c.absKey("ч", "KeyX"), "X"); assert.strictEqual(c.absKey("в", "KeyD"), "D"); assert.strictEqual(c.absKey("ш", "KeyI"), "N");   // русская раскладка: берётся буква на клавише
  assert.strictEqual(c.absKey("о", "KeyJ"), "M"); assert.strictEqual(c.absKey("я", "KeyZ"), null); assert.strictEqual(c.absKey("1", "Digit1"), null); assert.strictEqual(c.physKey("KeyM"), "m"); assert.strictEqual(c.physKey("Enter"), "");
  for (const a of Object.values({ a: c.absKey("m"), b: c.absKey("x"), c: c.absKey("o"), d: c.absKey("i") })) assert.ok(c.ABS.includes(a));
});
test("вычеты из нормы: отпуск и другое освобождение уменьшают по календарю, неявка — нет", () => {
  const D = base(), w = D.staff[0], b0 = c.yearBalance(D, w, 2026);
  assert.deepStrictEqual([b0.ded.hours, b0.ded.miss], [0, 0]);
  for (let d = 6; d <= 26; d++) D.cells["1|2026-07-" + c.pad(d)] = { a: "M" };                                       // отпуск 6–26 июля: 15 рабочих дней
  D.cells["1|2026-08-03"] = { a: "D" }; D.cells["1|2026-08-04"] = { a: "N" }; D.cells["1|2026-08-08"] = { a: "X" };   // 8 августа — суббота
  const b = c.yearBalance(D, w, 2026);
  assert.deepStrictEqual(b.ded.by.M, { days: 21, hours: c.r2(120 * (w.rate || 1)) });
  assert.deepStrictEqual([b.ded.by.D.days, b.ded.by.X.days, b.ded.by.X.hours, b.ded.miss], [1, 1, 0, 1]);
  assert.strictEqual(b.yearNorm, c.r2(b0.yearNorm - b.ded.hours)); assert.strictEqual(b.ded.hours, c.r2(b.ded.by.M.hours + b.ded.by.D.hours));
  assert.strictEqual(c.r2(b.yearNorm + b.ded.hours + b.ded.out), c.r2(b0.yearNorm + b0.ded.out));                  // норма без вычетов не изменилась
  assert.deepStrictEqual([c.absKey("d"), c.absKey("Д")], ["D", "D"]); assert.deepStrictEqual(c.validate(D), []);
});
test("файл данных: перевод с версии 4; смена с кодом D из версии 1 остаётся сменой", () => {
  const D4 = base(); D4.cells["1|2026-11-10"] = { a: "N" }; D4.v = 4; const D = c.migrate({ app: "shift-planner", v: 4, D: D4 });
  assert.strictEqual(D.v, 5); assert.deepStrictEqual(D.cells, D4.cells); assert.deepStrictEqual(D.staff, D4.staff); assert.deepStrictEqual(c.validate(D), []);
  const v1 = base(); v1.v = 1; delete v1.frozen; delete v1.lock; v1.shifts.push(Object.assign({}, v1.shifts[0], { code: "D", start: "09:00", end: "18:00" })); v1.cells = { "1|2026-10-05": { c: "D" }, "1|2026-10-06": { c: "M" } };
  const m = c.migrate(v1); assert.strictEqual(m.cells["1|2026-10-05"].ps, "09:00"); assert.strictEqual(m.cells["1|2026-10-05"].a, undefined); assert.deepStrictEqual(m.cells["1|2026-10-06"], { a: "M" });
});

test("доплата за ночь и многосменный режим: ночная и вечерняя смена, остальные — по ночным часам (постановление № 74)", () => {
  const D = base(), w = D.staff[0], set = (...x) => { D.shifts = x.map(v => ({ code: v[0], start: v[1], end: v[2], brk: v[3] || 0 })); };
  D.staff.push({ id: 2, name: "İkinci", pos: "", outlet: "A", hire: "", leave: "", rate: 1, week: 40, minor: false }, { id: 3, name: "Başqa nöqtə", pos: "", outlet: "B", hire: "", leave: "", rate: 1, week: 40, minor: false });
  // три смены по 8 ч: 00–08 ночная (6 ч из 8 ночью), 16–00 перед ней — вечерняя, 08–16 — обычная
  set(["A", "08:00", "16:00"], ["B", "16:00", "00:00"], ["C", "00:00", "08:00"]);
  put(D, 1, "2026-10-05", "A"); put(D, 1, "2026-10-06", "B"); put(D, 1, "2026-10-07", "C"); put(D, 2, "2026-10-05", "C");
  assert.deepStrictEqual(c.shiftRegime(D, "A", 2026, 10), { night: ["00:00-08:00"], eve: ["16:00-00:00"] });
  assert.deepStrictEqual(c.nightPay(D, w, 2026, 10), { nsh: 8, eve: 8, nplain: 0 });           // вечерняя 16–00: 2 ночных часа отдельно не считаются — доплата идёт за все 8 ч
  assert.strictEqual(c.monthStat(D, w, 2026, 10).night, 8);                                     // ночные часы в табеле — как раньше: 2 + 6
  assert.deepStrictEqual(c.nightPay(D, D.staff[2], 2026, 10), { nsh: 0, eve: 0, nplain: 0 });
  // ровно половина времени ночью (18:00–02:00) — уже ночная смена; смена перед ней — вечерняя при любых часах
  const E = base(); E.shifts = [{ code: "A", start: "10:00", end: "18:00", brk: 0 }, { code: "B", start: "18:00", end: "02:00", brk: 0 }];
  put(E, 1, "2026-10-05", "A"); put(E, 1, "2026-10-06", "B", { e: "03:00" });
  assert.deepStrictEqual(c.shiftRegime(E, "A", 2026, 10), { night: ["18:00-02:00"], eve: ["10:00-18:00"] });
  assert.deepStrictEqual(c.nightPay(E, E.staff[0], 2026, 10), { nsh: 9, eve: 8, nplain: 0 });   // смена определяется плановым временем, часы — фактические
  // одна смена на точке — режим не многосменный: 20 % только за ночные часы
  const F = base(); F.shifts = [{ code: "C", start: "22:00", end: "06:00", brk: 0 }]; put(F, 1, "2026-10-05", "C");
  assert.deepStrictEqual(c.nightPay(F, F.staff[0], 2026, 10), { nsh: 0, eve: 0, nplain: 8 });
  // смена длиннее 8 ч в многосменный режим не входит (п. 6 Разъяснения): у неё только ночные часы
  const G = base(); put(G, 1, "2026-10-05", "1"); put(G, 1, "2026-10-06", "N"); put(G, 1, "2026-10-07", "7");
  assert.deepStrictEqual(c.shiftRegime(G, "A", 2026, 10), { night: [], eve: [] });
  assert.deepStrictEqual(c.nightPay(G, G.staff[0], 2026, 10), { nsh: 0, eve: 0, nplain: 9.5 }); // 20:00–08:00 — 8 ч, 15:00–23:30 — 1,5 ч
  // перерыв в длину смены не входит: 15:00–23:30 с перерывом 30 мин — это 8 ч
  assert.strictEqual(c.shiftRegime(Object.assign(G, { shifts: G.shifts.concat([{ code: "X", start: "23:00", end: "07:00", brk: 0 }]) }), "A", 2026, 10).night.length, 0);
  put(G, 1, "2026-10-08", "X"); assert.deepStrictEqual(c.shiftRegime(G, "A", 2026, 10), { night: ["23:00-07:00"], eve: ["15:00-23:30"] });
});
test("доплата за ночь: закрытый месяц хранит часы; месяц, закрытый прежней версией, считается по ячейкам", () => {
  const D = base(), w = D.staff[0]; D.shifts = [{ code: "B", start: "16:00", end: "00:00", brk: 0 }, { code: "C", start: "00:00", end: "08:00", brk: 0 }];
  put(D, 1, "2026-10-05", "B"); put(D, 1, "2026-10-07", "C"); c.closeMonth(D, 2026, 10);
  assert.deepStrictEqual(c.nightPay(D, w, 2026, 10), { nsh: 8, eve: 8, nplain: 0 }); assert.strictEqual(D.frozen["2026-10"]["1"].nsh, 8);
  w.outlet = "B"; D.staff.push({ id: 2, name: "Yeni", pos: "", outlet: "B", hire: "", leave: "", rate: 1, week: 40, minor: false });
  assert.deepStrictEqual(c.nightPay(D, w, 2026, 10), { nsh: 8, eve: 8, nplain: 0 });           // перевод на другую точку закрытый месяц не меняет
  for (const k of ["nsh", "eve", "nplain"]) delete D.frozen["2026-10"]["1"][k]; w.outlet = "A";
  assert.deepStrictEqual(c.nightPay(D, w, 2026, 10), { nsh: 8, eve: 8, nplain: 0 });           // старый файл: полей нет — расчёт по ячейкам месяца
  assert.deepStrictEqual(c.validate(c.migrate({ D })), []);
});

test("свод для бухгалтера: норма для часовой ставки, часы оклада, дни отсутствий, итог в часовых ставках (ст. 149.3)", () => {
  const D = base(), w = D.staff[0];
  for (const d of [25, 26, 27]) D.cells["1|2026-11-" + d] = { a: "M" };                        // отпуск: среда–пятница, 24 ч по календарю
  D.cells["1|2026-11-19"] = { a: "N" }; D.cells["1|2026-11-21"] = { a: "N" };                 // неявка в четверг (8 ч) и в субботу (0 ч по календарю)
  D.cells["1|2026-11-12"] = { a: "O" }; D.cells["1|2026-11-13"] = { a: "X" }; D.cells["1|2026-11-16"] = { a: "D" };
  let s = c.monthStat(D, w, 2026, 11);
  assert.strictEqual(s.cal, 152); assert.strictEqual(s.norm, 152 - 24 - 24); assert.strictEqual(s.paid, 152 - 24 - 24 - 8);   // оклад делится на 152 при любых отсутствиях; неявка норму не уменьшает, но оклад за неё не начисляется
  assert.deepStrictEqual(c.absDays(D, w, 2026, 11), { M: 3, X: 1, O: 1, D: 1, N: 2 });
  w.rate = 0.5; s = c.monthStat(D, w, 2026, 11); assert.strictEqual(s.cal, 76); assert.strictEqual(s.paid, 48); w.rate = 1;
  w.week = 36; assert.strictEqual(c.monthStat(D, w, 2026, 11).cal, c.r2(19 * 7.2)); w.week = 40;
  const E = base(); E.staff[0].hire = "2026-11-16"; s = c.monthStat(E, E.staff[0], 2026, 11);   // принят посреди месяца: ставка та же, оклад — за свои дни
  assert.strictEqual(s.cal, 152); assert.strictEqual(s.paid, 88); assert.strictEqual(s.paid, s.norm);
  const F = base(); s = c.monthStat(F, F.staff[0], 2026, 11); assert.strictEqual(s.paid, s.cal);   // без отсутствий — полный оклад, сколько бы часов ни отработано
  assert.strictEqual(c.payTotal({ hol: 16, hours: 152, norm: 128 }, { nplain: 2, eve: 8, nsh: 8 }, { pay: 10 }), 57.2);   // 0,4 + 1,6 + 3,2 + 16 × 2 + 10 × 2
  assert.strictEqual(c.payTotal({ hol: 16, hours: 120, norm: 128 }, { nplain: 0, eve: 0, nsh: 0 }, null), 16);             // праздник в пределах нормы — одна ставка
  // закрытый месяц хранит оба числа; месяц, закрытый прежней версией, считается по текущим данным
  c.closeMonth(D, 2026, 11); w.rate = 0.5; assert.deepStrictEqual(c.payBase(D, w, 2026, 11), { cal: 152, paid: 96 });
  delete D.frozen["2026-11"]["1"].cal; delete D.frozen["2026-11"]["1"].paid; assert.deepStrictEqual(c.payBase(D, w, 2026, 11), { cal: 76, paid: 48 });
});

test("демо-файл: открывается, без нарушений, числа случаев совпадают с docs/demo.md", () => {
  const D = c.migrate(JSON.parse(fs.readFileSync(path.join(__dirname, "../dist/demo-2026.json"), "utf8"))), by = id => D.staff.find(w => w.id === id);
  assert.deepStrictEqual(c.validate(D), []); assert.strictEqual(D.staff.length, 13); assert.strictEqual(D.period, 12);
  const left = id => c.yearBalance(D, by(id), 2026).left, ot = id => c.overtime(D, by(id), 2026, 12);
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 8, 9].map(left), [2, 2, -54, 34, 2, 10, 1, 7]);
  assert.strictEqual(ot(3).pay, 54); assert.strictEqual(ot(4).pay, 0);
  assert.deepStrictEqual(ot(7), { over: 70, holOver: 64, pay: 6 });                             // праздничные, уже оплаченные вдвойне, из сверхурочных вычтены
  assert.strictEqual(ot(10).pay, 21); assert.strictEqual(c.monthStat(D, by(10), 2026, 12).paid, 88);   // увольнение 15 декабря: расчёт в месяце увольнения
  assert.strictEqual(c.yearBalance(D, by(5), 2026).ded.hours, 80); assert.strictEqual(c.monthStat(D, by(6), 2026, 10).paid, 168);   // неявка: оклад за 168 ч из 176
  assert.deepStrictEqual(c.shiftRegime(D, "Mağaza 24 saat", 2026, 12), { night: ["00:00-08:00"], eve: ["16:00-00:00"] });
  assert.deepStrictEqual([11, 12, 13].map(id => c.nightPay(D, by(id), 2026, 12)), [{ nsh: 0, eve: 0, nplain: 0 }, { nsh: 0, eve: 168, nplain: 0 }, { nsh: 168, eve: 0, nplain: 0 }]);
});

test("проверка обновлений: при первом запуске, затем не чаще раза в час", () => {
  const t0 = Date.UTC(2026, 11, 22, 5, 0);
  assert.strictEqual(c.updateDue(undefined, t0), true); assert.strictEqual(c.updateDue(0, t0), true);   // ни разу не проверяли, в том числе запись прежней версии программы (без времени)
  assert.strictEqual(c.updateDue(t0, t0 + 59 * 60000), false); assert.strictEqual(c.updateDue(t0, t0 + 60 * 60000), true);
  assert.strictEqual(c.updateDue(t0, t0 - 1), true);                                                    // часы компьютера перевели назад — не ждать вечно
});
