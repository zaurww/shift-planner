// Сценарий проверки экрана: tests/run.py вставляет его в конец собранной программы, открывает в браузере без окна
// и ждёт результат по адресу REPORT_URL (его подставляет run.py).
(async function () {
  const show = extra => fetch(REPORT_URL, { method: "POST", mode: "no-cors", body: R.concat(extra || []).join("\n") }).catch(() => {});
  const R = [], ok = (n, cnd) => R.push((cnd ? "PASS " : "FAIL ") + n);
  try {
    localStorage.clear(); D = fresh(); stamp = ""; undoStack = []; ui = { lang: "ru", year: 2026, month: 12, view: "plan" }; render();
    ok("пустая программа: подсказка, нет сетки", /Работников пока нет/.test($("notes").textContent) && !document.querySelector("td.day"));
    ui.view = "set"; render();
    const q = s => document.querySelector(s), set = (k, v) => { const el = q(`[data-k="${k}"]`); if (el.type === "checkbox") el.checked = v; else el.value = v; el.onchange(); }, yes = () => $("askY").click();
    ok("работника нельзя добавить без точки", q('[data-add="w"]').disabled);
    q('[data-add="o"]').click(); set("o.0.name", "Merkez"); q('[data-add="o"]').click(); set("o.1.name", " merkez ");
    ok("дубликат точки отклонён", /уже есть/.test($("notes").textContent) && D.outlets[1].name !== "merkez");
    for (const [i, a, b] of [[0, "07:00", "15:30"], [1, "08:00", "16:30"], [2, "15:00", "23:30"]]) { q('[data-add="h"]').click(); set(`h.${i}.start`, a); set(`h.${i}.end`, b); set(`h.${i}.brk`, 30); }
    set("h.2.code", "7"); set("h.1.code", "7"); ok("дубликат кода смены отклонён", D.shifts[1].code === "2" && /таким кодом/.test($("notes").textContent));
    set("h.0.end", "23:00"); ok("смена длиннее 12 ч отклонена", D.shifts[0].end === "15:30");
    q('[data-add="w"]').click(); set("w.0.name", "Əliyev Maqsud"); q('[data-add="w"]').click(); set("w.1.name", "əliyev  maqsud");
    ok("дубликат работника отклонён", D.staff[1].name !== "əliyev  maqsud" && /уже есть в списке/.test($("notes").textContent));
    set("w.1.name", "Həsənova Aygün"); set("w.1.name", ""); ok("пустое имя отклонено", D.staff[1].name === "Həsənova Aygün");
    set("g.minRest", 8); ok("отдых меньше 12 ч отклонён", D.minRest === 12); set("g.org", "Test");
    ui.view = "plan"; render();
    const w = D.staff[0], cell = (d, id) => q(`td.day[data-id="${id || w.id}"][data-ds="2026-12-${String(d).padStart(2, "0")}"]`);
    cell(1).click(); ok("окно выбора открывается", $("pop").style.display === "block" && $("pop").querySelectorAll(".opts button").length === 3);
    $("pop").querySelector('button[data-c="7"]').click(); ok("смена поставлена со своим временем", cell(1).textContent === "7" && D.cells["1|2026-12-01"].ps === "15:00");
    cell(2).click(); const b1 = $("pop").querySelector('button[data-c="1"]'); ok("предупреждение у смены на завтра", b1.classList.contains("warn") && /7,5/.test(b1.textContent));
    b1.click(); ok("красная ячейка и причина в списке", cell(2).classList.contains("bad") && /7,5/.test($("problems").textContent));
    $("undo").click(); ok("отмена", cell(2).textContent === "" && !/7,5/.test($("problems").textContent));
    cur = { id: w.id, ds: "2026-12-03" }; render(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "2" })); ok("ввод с клавиатуры и переход вправо", cell(3).textContent === "2" && cur.ds === "2026-12-04");
    cell(3).click(); $("fe").value = "19:00"; $("fe").onchange(); ok("фактическое время: 10,5 ч и метка", cell(3).classList.contains("fact") && monthStat(D, w, 2026, 12).hours === 18.5);
    cell(7).click(); $("pop").querySelector('button[data-a="M"]').click(); ok("отпуск уменьшает норму", cell(7).classList.contains("abs") && monthStat(D, w, 2026, 12).norm === 167);
    ui.view = "set"; render(); const h0 = monthStat(D, w, 2026, 12).hours;
    set("h.2.start", "10:00"); set("h.2.end", "12:00"); ok("изменение времени смены не трогает поставленные", monthStat(D, w, 2026, 12).hours === h0 && D.cells["1|2026-12-01"].ps === "15:00");
    q('[data-del="h.2"]').click(); yes(); ok("удаление смены не трогает поставленные", D.shifts.length === 2 && monthStat(D, w, 2026, 12).hours === h0);
    set("w.0.leave", "2026-12-02"); ok("увольнение раньше поставленных смен отклонено", D.staff[0].leave === "" && /позже даты увольнения/.test($("notes").textContent));
    set("w.0.leave", "2026-12-20"); ok("увольнение: норма до 20.12", monthStat(D, D.staff[0], 2026, 12).norm === 104 && overtime(D, D.staff[0], 2026, 12) !== null);
    q('[data-del="w.0"]').click(); ok("работник со сменами не удаляется", D.staff.length === 2 && /дату увольнения/.test($("notes").textContent));
    q('[data-del="o.0"]').click(); ok("точка с работниками не удаляется", D.outlets.length === 2);
    q('[data-del="w.1"]').click(); yes(); ok("пустой работник удаляется после подтверждения", D.staff.length === 1);
    set("c.2026.hol", "1.01, 45.01"); ok("неверная дата календаря отклонена", D.cal["2026"].hol.length === 16 && /не распознана/.test($("notes").textContent));
    q('[data-add^="c."]').click(); set("c.2027.hol", "1.01, 2.01, 31.12"); ok("календарь 2027 добавлен", D.cal["2027"].hol.join() === "01-01,01-02,12-31");
    ui.view = "plan"; render(); $("lock").click(); yes();
    const frozen = JSON.stringify(monthStat(D, w, 2026, 12));
    ok("месяц закрыт: щелчок не открывает окно", isClosed(D, 2026, 12) && (cell(10).click(), $("pop").style.display !== "block") && /Месяц закрыт/.test($("notes").textContent));
    cur = { id: w.id, ds: "2026-12-10" }; document.dispatchEvent(new KeyboardEvent("keydown", { key: "1" })); ok("месяц закрыт: клавиатура не меняет", !D.cells["1|2026-12-10"]);
    D.staff[0].rate = 0.5; ok("месяц закрыт: итоги не зависят от ставки", JSON.stringify(monthStat(D, w, 2026, 12)) === frozen); D.staff[0].rate = 1;
    $("lock").click(); yes(); ok("месяц открыт снова", !isClosed(D, 2026, 12));
    ok("табель и свод", (ui.view = "hours", render(), tabelRows().length === 2) && payRows().length === 2);
    const saved = localStorage.getItem(KEY), keep = JSON.stringify(D);
    ok("копия в браузере читается обратно", JSON.stringify(parseWrapped(saved).D) === keep);
    ok("испорченный файл не загружается", loadText("{broken") === false && loadText(JSON.stringify({ D: { v: 2, cells: { "9|2026-01-01": { a: "M" } }, staff: [], shifts: [] } })) === false && loadText(JSON.stringify({ D: Object.assign(emptyData(), { v: 99 }) })) === false && JSON.stringify(D) === keep);
    ok("файл версии 1 загружается с переводом", loadText(JSON.stringify({ D: { org: "Old", outlets: [{ name: "A" }], shifts: [{ code: "1", start: "07:00", end: "15:30", brk: 30 }], staff: [{ id: 1, name: "W", outlet: "A" }], cells: { "1|2026-10-01": { c: "1" } }, cal: {} } })) === true && D.cells["1|2026-10-01"].pe === "15:30" && !!D.cal["2026"]);
    $("undo").click(); ok("загрузку файла можно отменить", JSON.stringify(D) === keep);
    for (let i = 0; i < 40 && !(await idb("readonly", st => st.getAllKeys()) || []).length; i++) await new Promise(r => setTimeout(r, 50)); snaps = []; await loadSnaps(); ok("копия дня создана", snaps.length === 1);
    ui.lang = "az"; for (const v of ["plan", "hours", "pay", "set", "help"]) { ui.view = v; render(); } ok("все экраны на азербайджанском без ошибок", $("err").style.display !== "block");
    const keys = o => Object.keys(o).sort().join(); ok("переводы полные", keys(T.az) === keys(T.ru) && keys(T.az.e) === keys(T.ru.e));
  } catch (e) { R.push("FAIL исключение: " + e.message); }
  localStorage.clear(); try { indexedDB.deleteDatabase(APP); } catch (e) {}
  show();
})();
