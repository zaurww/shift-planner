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
    ok("отметка о сохранении видна без кнопки «Сохранить»", /Сохранено в браузере в \d\d:\d\d/.test($("fstat").textContent) && /сохраняется само/.test($("body").textContent) && JSON.parse(localStorage.getItem(KEY)).D.org === "Test");
    ui.view = "plan"; render();
    const w = D.staff[0], cell = (d, id) => q(`td.day[data-id="${id || w.id}"][data-ds="2026-12-${String(d).padStart(2, "0")}"]`);
    cell(1).click(); ok("окно выбора открывается", $("pop").style.display === "block" && $("pop").querySelectorAll(".opts button").length === 3);
    $("pop").querySelector('button[data-c="7"]').click(); ok("смена поставлена со своим временем", cell(1).textContent === "7" && D.cells["1|2026-12-01"].ps === "15:00");
    ok("остаток периода: период в заголовке, норма и часы по месяцам в подсказке", /октябрь–декабрь/.test(q("thead").textContent) && /ноябрь: норма 152, часы 0\nдекабрь: норма 175, часы 8/.test(q("td.sum[title]").title) && /Норма периода \(октябрь–декабрь\)/.test(payRows()[0].join("|")));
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
    // ---- быстрый ввод
    const code = d => (D.cells["1|2026-12-" + String(d).padStart(2, "0")] || {}).c, key = k => document.dispatchEvent(new KeyboardEvent("keydown", { key: k })), note = re => re.test($("notes").textContent);
    ui.view = "plan"; cur = { id: 1, ds: "2026-12-08" }; sel = { id: 1, ds: "2026-12-11" }; render();
    ok("выделение нескольких ячеек подсвечено", cell(9).classList.contains("in") && !cell(12).classList.contains("in"));
    const u0 = undoStack.length; key("1"); ok("код смены ставит её во все выделенные ячейки одним шагом", [8, 9, 10, 11].every(d => code(d) === "1") && !code(12) && undoStack.length === u0 + 1);
    $("undo").click(); ok("отмена снимает всё выделение разом", [8, 9, 10, 11].every(d => !code(d)));
    openPop(); ok("окно выбора для нескольких ячеек", $("pop").style.display === "block" && /Работников: 1/.test($("pop").textContent) && !$("fs"));
    $("pop").querySelector('button[data-c="2"]').click(); ok("смена из окна — во все выделенные", [8, 9, 10, 11].every(d => code(d) === "2") && $("pop").style.display === "none");
    cell(14).dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true })); cell(15).dispatchEvent(new MouseEvent("mouseenter", { buttons: 1 })); document.dispatchEvent(new MouseEvent("mouseup"));
    ok("мышью: провести по ячейкам — выделить и открыть окно", !!sel && cur.ds === "2026-12-14" && sel.ds === "2026-12-15" && $("pop").style.display === "block" && cell(15).classList.contains("in"));
    $("pop").querySelector('button[data-c="1"]').click(); ok("мышью: смена поставлена в обе ячейки", code(14) === "1" && code(15) === "1");
    cur = { id: 1, ds: "2026-12-19" }; sel = { id: 1, ds: "2026-12-22" }; render(); key("1"); ok("выделение: за датой увольнения смена не ставится", code(19) === "1" && code(20) === "1" && !code(21) && !code(22));
    cur = { id: 1, ds: "2026-12-08" }; sel = { id: 1, ds: "2026-12-14" }; render(); openPop(); $("rep").click();
    ok("повтор недели до конца месяца", [15, 16, 17, 18].every(d => code(d) === "2") && !code(19) && !code(20) && !code(21) && sel === null);
    $("undo").click(); ok("повтор отменяется одним шагом", code(15) === "1" && code(19) === "1" && !code(16));
    D.cells["1|2026-11-03"] = makeCell(D.shifts[1]); D.cells["1|2026-11-04"] = makeCell(D.shifts[0]); D.cells["1|2026-11-06"] = { c: "7", ps: "15:00", pe: "23:30", b: 30 }; render();
    $("cpm").click(); yes(); ok("копия прошлого месяца: по дням недели, только в пустые, удалённая смена не ставится", code(2) === "1" && code(1) === "7" && !code(4) && note(/Поставлено смен: 1/) && note(/Не поставлено: 1/));
    $("cpm").click(); ok("повторная копия: нечего копировать", $("ask").style.display !== "block" && note(/Копировать нечего/));
    // ---- код проверяющего
    const lk = (a, b, c, act) => { ui.view = "set"; render(); if ($("lk0")) $("lk0").value = a; $("lk1").value = b; $("lk2").value = c; q(`[data-lock="${act}"]`).click(); };
    const lockBy = v => { ui.view = "plan"; render(); $("lock").click(); $("askC").value = v; $("askY").click(); };
    lk("", "12", "12", "set"); ok("короткий код отклонён", !D.lock && note(/от 4 до 32/));
    lk("", "kod-1", "kod-2", "set"); ok("код с опечаткой при повторе отклонён", !D.lock && note(/не совпадают/));
    lk("", "kod-1", "kod-1", "set"); ok("код задан: в данных его нет, отмена недоступна", !!D.lock && !localStorage.getItem(KEY).includes("kod-1") && undoStack.length === 0);
    lockBy("kod-9"); ok("неверный код месяц не закрывает", !isClosed(D, 2026, 12) && /неверный/.test($("askE").textContent));
    $("askC").value = "kod-1"; $("askY").click(); ok("верный код закрывает и подписывает месяц", isClosed(D, 2026, 12) && !!D.lock.months["2026-12"] && note(/закрыт проверяющим/) && $("undo").disabled);
    lockBy("kod-9"); ok("закрытый кодом месяц без кода не открыть", isClosed(D, 2026, 12) && openMonth(D, 2026, 12) === false && isClosed(D, 2026, 12)); $("askN").click();
    D.cells["1|2026-12-02"].pe = "14:00"; lk("kod-1", "", "", "verify"); ok("изменение закрытого месяца в обход программы обнаружено", note(/в обход программы: декабрь 2026/));
    D.cells["1|2026-12-02"].pe = "15:30"; lk("kod-1", "", "", "verify"); ok("нетронутые закрытые месяцы в порядке", note(/в порядке: 1/));
    lk("kod-9", "", "", "del"); ok("код нельзя убрать, не зная его", !!D.lock && note(/неверный/));
    lk("kod-1", "kod-22", "kod-22", "set"); ok("смена кода: старый не подходит, подпись действует", codeKey(D, "kod-1") === null && verifyLock(D, codeKey(D, "kod-22")).length === 0);
    lockBy("kod-22"); ok("месяц открыт кодом, подпись снята", !isClosed(D, 2026, 12) && !D.lock.months["2026-12"]);
    lk("kod-22", "", "", "del"); ok("код убран", D.lock === null && note(/Код убран/));
    ui.view = "set"; render(); $("pasteW").value = "1\tHəsənova Aygün\tBarista\r\n2\təliyev  maqsud\tKassir\r\n\r\nMəmmədov Rauf"; $("pasteO").value = D.outlets[1].name; $("pasteB").click();
    ok("список из Excel: работники добавлены, дубликат пропущен и назван", D.staff.length === 3 && D.staff[1].name === "Həsənova Aygün" && D.staff[1].pos === "Barista" && D.staff[1].outlet === D.outlets[1].name && D.staff[2].id === 3 && note(/Добавлено работников: 2/) && note(/уже есть в списке: əliyev maqsud/));
    $("undo").click(); ok("вставка списка отменяется одним шагом", D.staff.length === 1);
    $("pasteW").value = " \n"; $("pasteB").click(); ok("пустой список отклонён", D.staff.length === 1 && note(/Список пуст/));
    for (let i = 0; i < 40 && !(await idb("readonly", st => st.getAllKeys()) || []).length; i++) await new Promise(r => setTimeout(r, 50)); snaps = []; await loadSnaps(); ok("копия дня создана", snaps.length === 1);
    ui.lang = "az"; for (const v of ["plan", "hours", "pay", "set", "help"]) { ui.view = v; render(); } ok("все экраны на азербайджанском без ошибок", $("err").style.display !== "block");
    const keys = o => Object.keys(o).sort().join(); ok("переводы полные", keys(T.az) === keys(T.ru) && keys(T.az.e) === keys(T.ru.e));
  } catch (e) { R.push("FAIL исключение: " + e.message); }
  localStorage.clear(); try { indexedDB.deleteDatabase(APP); } catch (e) {}
  show();
})();
