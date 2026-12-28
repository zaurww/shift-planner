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
    ok("время смены — обычное поле для ввода руками, без AM/PM", q('[data-k="h.1.start"]').type === "text" && q('[data-k="h.1.start"]').value === "08:00");
    set("h.1.start", "830"); const t830 = D.shifts[1].start; set("h.1.start", "8"); ok("время руками: «830» → 08:30, «8» → 08:00", t830 === "08:30" && D.shifts[1].start === "08:00");
    set("h.1.start", "8 pm"); ok("неверное время отклонено с фразой", D.shifts[1].start === "08:00" && /24-часовом/.test($("notes").textContent));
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
    ok("в окне написано, с какого времени сегодня можно начинать", /Сегодня не раньше 11:30/.test($("pop").textContent));
    b1.click(); ok("красная ячейка и причина в списке", cell(2).classList.contains("bad") && /7,5/.test($("problems").textContent));
    $("undo").click(); ok("отмена", cell(2).textContent === "" && !/7,5/.test($("problems").textContent));
    ok("пустая ячейка в заполненной строке — прочерк (выходной), незаполненная строка пуста, в легенде есть пояснение", cell(2).classList.contains("off") && /–/.test(getComputedStyle(cell(2), "::after").content) && !cell(1).classList.contains("off") && !cell(2, D.staff[1].id).classList.contains("off") && /выходной по графику/.test($("legend").textContent));
    { D.staff[0].minor = true; render(); const p1 = /нет 18 лет.*с 20:00 до 07:00/.test($("problems").textContent) && cell(1).classList.contains("bad");
      cell(31).click(); const b = $("pop").querySelector('button[data-c="1"]'), p2 = b.classList.contains("warn") && /в праздник работать нельзя/.test(b.textContent); b.click();
      const p3 = cell(31).classList.contains("bad") && /смена попадает на праздничный день/.test($("problems").textContent); $("undo").click(); closePop(); D.staff[0].minor = false; render();
      ok("до 18 лет: вечерняя смена и смена в праздник — предупреждение в окне выбора, красная ячейка и строка в списке; поставить можно", p1 && p2 && p3 && !D.cells["1|2026-12-31"] && !/нет 18 лет/.test($("problems").textContent)); }
    cur = { id: w.id, ds: "2026-12-03" }; render(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "2" })); ok("ввод с клавиатуры и переход вправо", cell(3).textContent === "2" && cur.ds === "2026-12-04");
    { const kd = k => document.dispatchEvent(new KeyboardEvent("keydown", { key: k })); cur = { id: w.id, ds: "2026-12-05" }; render(); kd("m"); kd("İ"); kd("б");
      ok("отсутствия с клавиатуры: M, İ и русская Б ставятся и курсор идёт вправо", D.cells["1|2026-12-05"].a === "M" && D.cells["1|2026-12-06"].a === "N" && D.cells["1|2026-12-07"].a === "X" && cur.ds === "2026-12-08" && cell(6).textContent === "НН");
      for (const d of ["05", "06", "07"]) { cur = { id: w.id, ds: "2026-12-" + d }; kd("Delete"); } }
    cell(3).click(); $("fe").value = "25"; $("fe").onchange(); ok("неверное фактическое время отклонено с фразой", !D.cells[w.id + "|2026-12-03"].e && /24-часовом/.test($("fx").textContent));
    $("fe").value = "19"; $("fe").onchange(); ok("фактическое время: 10,5 ч и метка", cell(3).classList.contains("fact") && monthStat(D, w, 2026, 12).hours === 18.5);
    cell(7).click(); $("pop").querySelector('button[data-a="M"]').click(); ok("отпуск уменьшает норму", cell(7).classList.contains("abs") && monthStat(D, w, 2026, 12).norm === 167);
    cell(8).click(); $("pop").querySelector('button[data-a="N"]').click(); ok("неявка: отметка в ячейке, норма не уменьшается, день виден в своде", cell(8).classList.contains("noshow") && cell(8).textContent === "НН" && monthStat(D, w, 2026, 12).norm === 167 && payRows()[1][15] === 1);
    $("pop").querySelector('button[data-a=""]').click();
    ui.view = "bal"; render(); const br = () => [...document.querySelectorAll("#balT tbody tr:not(.group)")], find = v => { $("balQ").value = v; $("balQ").oninput(); };
    ok("номер версии программы виден в шапке", /^версия \d+\.\d+\.\d+$/.test($("ver").textContent));
    ok("баланс за год: все работники, часы месяца и разница с нормой", $("mname").textContent === "2026" && br().length === 2 && br()[0].cells[12].textContent === "18,5−148,5" && br()[0].cells[11].textContent === "" && br()[0].cells[13].textContent === "18,5−148,5" && /норма 167, часы 18,5/.test(br()[0].cells[12].title));
    find(" HƏSƏN"); ok("баланс: поиск по имени", br().length === 1 && /Həsənova/.test(br()[0].textContent));
    find("zzz"); ok("баланс: никого не найдено", br().length === 0 && /Никого не найдено/.test($("balT").textContent)); find("");
    $("next").click(); ok("баланс: стрелки листают годы", ui.year === 2027 && ui.month === 12 && $("mname").textContent === "2027" && br().length === 2 && br()[0].cells[12].textContent === ""); $("prev").click();
    ui.view = "set"; render(); const h0 = monthStat(D, w, 2026, 12).hours;
    set("h.2.start", "10:00"); set("h.2.end", "12:00"); ok("изменение времени смены не трогает поставленные", monthStat(D, w, 2026, 12).hours === h0 && D.cells["1|2026-12-01"].ps === "15:00");
    set("h.2.end", "23:00"); ui.view = "plan"; render(); ok("ячейка со старым временем смены отмечена, в подсказке оба времени", D.shifts[2].end === "23:00" && cell(1).classList.contains("old") && /15:00–23:30/.test(cell(1).title) && /сейчас в «Настройках»: 15:00–23:00/.test(cell(1).title) && !cell(3).classList.contains("old") && /фактически: 08:00–19:00/.test(cell(3).title) && /изменено в «Настройках»/.test($("legend").textContent)); ui.view = "set"; render();
    q('[data-del="h.2"]').click(); yes(); ok("удаление смены не трогает поставленные", D.shifts.length === 2 && monthStat(D, w, 2026, 12).hours === h0);
    set("w.0.leave", "2026-12-02"); ok("увольнение раньше поставленных смен отклонено", D.staff[0].leave === "" && /позже даты увольнения/.test($("notes").textContent));
    set("w.0.leave", "2026-12-20"); ok("увольнение: норма до 20.12", monthStat(D, D.staff[0], 2026, 12).norm === 104 && overtime(D, D.staff[0], 2026, 12) !== null);
    q('[data-del="w.0"]').click(); ok("работник со сменами не удаляется", D.staff.length === 2 && /дату увольнения/.test($("notes").textContent));
    q('[data-del="o.0"]').click(); ok("точка с работниками не удаляется", D.outlets.length === 2);
    q('[data-del="w.1"]').click(); yes(); ok("пустой работник удаляется после подтверждения", D.staff.length === 1);
    set("c.2026.hol", "1.01, 45.01"); ok("неверная дата календаря отклонена", D.cal["2026"].hol.length === 16 && /не распознана/.test($("notes").textContent));
    ok("календарь 2027 встроен: даты на месте, норма 1922", D.cal["2027"].off.join() === "01-04,03-25,03-26,05-10,05-18,06-28" && /2027: норма года 1922 ч/.test($("body").textContent) && !q("p.norms.bad"));
    set("c.2027.off", "25.03, 26.03, 10.05, 18.05, 28.06"); ok("календарь 2027 без перенесённого выходного: программа называет официальную цифру", /норма года 1930 ч.*официальная цифра 1922 ч/.test(q("p.norms.bad").textContent)); $("undo").click();
    delete D.cal["2027"]; render(); q('[data-add^="c."]').click(); ok("«Добавить 2027 год» подставляет встроенные даты", D.cal["2027"].hol.length === 19 && D.cal["2027"].off[0] === "01-04"); $("undo").click(); D.cal["2027"] = calDefaults()["2027"]; render();
    q('[data-add^="c."]').click(); set("c.2028.hol", "1.01, 2.01, 31.12"); ok("календарь 2028 добавлен пустым и заполняется руками", D.cal["2028"].hol.join() === "01-01,01-02,12-31");
    ui.view = "plan"; render(); $("lock").click(); yes();
    const frozen = JSON.stringify(monthStat(D, w, 2026, 12));
    ok("месяц закрыт: щелчок не открывает окно", isClosed(D, 2026, 12) && (cell(10).click(), $("pop").style.display !== "block") && /Месяц закрыт/.test($("notes").textContent));
    cur = { id: w.id, ds: "2026-12-10" }; document.dispatchEvent(new KeyboardEvent("keydown", { key: "1" })); ok("месяц закрыт: клавиатура не меняет", !D.cells["1|2026-12-10"]);
    D.staff[0].rate = 0.5; ok("месяц закрыт: итоги не зависят от ставки", JSON.stringify(monthStat(D, w, 2026, 12)) === frozen); D.staff[0].rate = 1;
    $("lock").click(); yes(); ok("месяц открыт снова", !isClosed(D, 2026, 12));
    ok("табель и свод", (ui.view = "hours", render(), tabelRows().length === 2) && payRows().length === 2);
    ok("свод: норма для часовой ставки и часы оклада — первые два столбца, пояснение называет оба", (() => { const r = payRows(), s = monthStat(D, D.staff.find(visible), 2026, 12); ui.view = "pay"; render(); const ok = r[0].length === 19 && r[1][2] === num(s.cal) && r[1][3] === num(s.paid) && $("hint").textContent.includes(r[0][2]) && $("hint").textContent.includes("149.3"); ui.view = "hours"; render(); return ok; })());
    ok("свод: ночные часы, вечерние и ночные смены — три столбца, строка той же длины, что заголовок", payRows()[0].length === payRows()[1].length && [4, 5, 6].every(i => /0,[24]/.test(payRows()[0][i]) && /^\d/.test(payRows()[1][i])) && (ui.view = "pay", render(), document.querySelectorAll("table.pay thead th").length === payRows()[0].length - 1));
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
    const pasteEv = (k, text) => { const dt = new DataTransfer(); dt.setData("text", text); q(`[data-k="${k}"]`).dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); };
    ui.view = "set"; render(); ok("отдельного поля для списка больше нет", !$("pasteW")); q('[data-add="w"]').click(); const u1 = undoStack.length;
    pasteEv("w.1.name", "Həsənova  Aygün\tBarista\t " + D.outlets[1].name + "\t08.12.2026\t\t0,5\t36\tbəli\r\nMəmmədov Rauf\tKassir\r\n");
    ok("ячейки из Excel вставляются прямо в таблицу работников: все столбцы, новые строки добавляются", D.staff.length === 3 && D.staff[1].name === "Həsənova Aygün" && D.staff[1].pos === "Barista" && D.staff[1].outlet === D.outlets[1].name && D.staff[1].hire === "2026-12-08" && D.staff[1].rate === 0.5 && D.staff[1].week === 36 && D.staff[1].minor === true && D.staff[2].name === "Məmmədov Rauf" && D.staff[2].pos === "Kassir" && D.staff[2].id === 3 && undoStack.length === u1 + 1 && note(/Вставлено строк: 2, из них новых работников: 1/));
    window.scrollTo(0, 99999); q('[data-del="w.2"]').click(); const ar = $("ask").getBoundingClientRect(), hr = q("header").getBoundingClientRect();
    ok("вопрос об удалении виден и при прокрученном вниз списке", window.scrollY > 0 && ar.height > 0 && ar.top >= hr.bottom - 1 && ar.bottom <= window.innerHeight);
    yes(); ok("вставленный работник удаляется кнопкой «Удалить»", D.staff.length === 2); $("undo").click();
    $("undo").click(); ok("вставка из Excel отменяется одним шагом", D.staff.length === 2 && D.staff[1].pos === "");
    const st0 = JSON.stringify(D.staff); pasteEv("w.1.name", "Yeni İşçi\tBarista\tНет такой точки\r\nƏliyev  maqsud\tX");
    ok("вставка с неизвестной точкой отклонена целиком, фраза называет строку и столбец", JSON.stringify(D.staff) === st0 && note(/Ничего не вставлено\. Строка 2, «Точка», «Нет такой точки»/));
    pasteEv("w.1.name", "Yeni İşçi\tBarista\r\nƏliyev  maqsud\tX"); ok("вставка с повтором имени отклонена целиком", JSON.stringify(D.staff) === st0 && note(/Строка 3, «ФИО».*уже есть в списке/));
    pasteEv("w.1.hire", "32.12.2026"); ok("неверная дата при вставке отклонена", JSON.stringify(D.staff) === st0 && note(/Дата неверная/));
    $("undo").click();
    for (let i = 0; i < 40 && !(await idb("readonly", st => st.getAllKeys()) || []).length; i++) await new Promise(r => setTimeout(r, 50)); snaps = []; await loadSnaps(); ok("копия дня создана", snaps.length === 1);
    { ui.view = "bal"; ui.year = 2026; render(); const b = yearBalance(D, D.staff[0], 2026), row = balRows()[1], last = document.querySelector("#balT tbody tr:not(.group) td:last-child");
      ok("баланс: столбец «Осталось от нормы года» — норма года минус отработанное", /Осталось от нормы года/.test($("balT").textContent) && b.left === r2(b.yearNorm - b.hours) && b.left > 0 && last.textContent === num(b.left) && row[row.length - 1] === num(b.left) && balRows()[0].length === row.length);
      const n0 = b.yearNorm; setCell(D.staff[0].id, "2026-07-06", { a: "D" }); setCell(D.staff[0].id, "2026-07-07", { a: "M" }); ui.view = "bal"; render(); const b2 = yearBalance(D, D.staff[0], 2026), dc = document.querySelector("#balT tbody tr:not(.group) td:nth-last-child(2)");
      ok("баланс: столбец «Вычтено из нормы» — часы, дни по видам и расшифровка в подсказке", /Вычтено из нормы/.test($("balT").textContent) && b2.ded.hours === b.ded.hours + 16 && b2.ded.by.D.days === 1 && b2.ded.by.M.days === b.ded.by.M.days + 1 && b2.yearNorm === r2(n0 - 16) && dc.textContent === `${num(b2.ded.hours)}ОТ ${b2.ded.by.M.days} · Д 1` && /Отпуск: \d+ дн\., \d+ ч/.test(dc.title) && /Другое \(со средним заработком\): 1 дн\., 8 ч/.test(dc.title) && /норма без вычетов 1922 → норма работника/.test(dc.title) && balRows()[1][balRows()[1].length - 2] === num(b2.ded.hours));
      ok("баланс: столбец «Норма работника за год» — норма после вычетов", /Норма работника за год/.test($("balT").textContent) && document.querySelector("#balT tbody tr:not(.group) td:nth-last-child(3)").textContent === num(b2.yearNorm) && b2.left === r2(b2.yearNorm - b2.hours) && balRows()[1][balRows()[1].length - 3] === num(b2.yearNorm));
      $("undo").click(); $("undo").click(); ui.view = "plan"; render();
      const c0 = cur, s0 = sel, kd = k => document.dispatchEvent(new KeyboardEvent("keydown", { key: k })), mk = `${ui.year}-${String(ui.month).padStart(2, "0")}`; cur = null; sel = null; render(); kd("m");
      const none = cur === null; kd("ArrowDown"); const first = cur && cur.id === rowOrder()[0] && cur.ds.slice(0, 7) === mk && !!document.querySelector("td.day.cur"), d1 = cur && cur.ds; kd("ArrowLeft"); kd("ArrowRight");
      { const id = cur.id, back = cur.ds, ds = mk + "-02", k = id + "|" + ds, was = D.cells[k], n = undoStack.length; cur = { id, ds }; render(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "ь", code: "KeyM" })); const got = D.cells[k] && D.cells[k].a === "M"; while (undoStack.length > n) $("undo").click(); cur = { id, ds: back }; render();
        ok("клавиша M ставит отпуск и в русской раскладке, где она даёт «ь»", got && JSON.stringify(D.cells[k]) === JSON.stringify(was)); }
      ok("курсор ставится стрелкой без мыши; буква без курсора ничего не ставит", none && first && cur.ds === d1);
      const m0 = ui.month, id0 = cur.id; $("next").click(); const kept = cur && cur.id === id0 && ui.month !== m0; $("prev").click(); ok("при смене месяца курсор остаётся на том же работнике", kept && cur.id === id0 && ui.month === m0);
      cur = c0; sel = s0; render(); }
    showUpdate("99.0.0"); const upShown = $("upd").style.display === "block" && /Вышла новая версия программы — 99\.0\.0/.test($("upd").textContent) && !!$("upd").querySelector("a, button"); showUpdate(BUILD.split(" ")[0]);
    ok("сообщение о новой версии: показывается, только если версия новее", upShown && $("upd").style.display === "none");
    // ---- файл данных: заполненный файл нельзя молча затереть
    {
      const mine = JSON.stringify(D), mineStamp = stamp, full = wrap(), fake = text => { const f = { name: "test.json", text, writes: 0, getFile: async () => ({ text: async () => f.text, lastModified: f.writes }), createWritable: async () => ({ write: async x => { f.text = x; f.writes++; }, close: async () => {} }) }; return f; };
      const reset = () => { clearTimeout(saveTimer); saveTimer = null; fh = null; fstate = "none"; lastMod = 0; };
      let f = fake(full); D = fresh(); stamp = ""; await connect(f, "new");
      ok("«Создать файл данных» поверх заполненного файла из пустой программы: файл не затёрт, его данные загружены", f.writes === 0 && fstate === "ok" && JSON.stringify(D) === mine);
      reset(); f = fake(full); D = fresh(); D.org = "Другая"; stamp = "9999"; await connect(f, "new");
      ok("«Создать файл данных» поверх файла с другими данными: файл не затёрт, программа спрашивает", f.writes === 0 && fstate === "exists" && D.org === "Другая" && /другие данные/.test($("fstat").textContent) && !!$("ftheirs"));
      $("ftheirs").click(); await new Promise(r => setTimeout(r, 50)); ok("«Загрузить из файла» берёт данные файла", JSON.stringify(D) === mine && fstate === "ok" && f.writes === 0);
      reset(); f = fake(full); D = fresh(); stamp = "9999"; await connect(f, "resume");
      ok("«Подключить файл»: пустые данные браузера не затирают файл, даже если они новее", f.writes === 0 && JSON.stringify(D) === mine && fstate === "ok");
      reset(); f = fake(full); D = fresh(); D.org = "Другая"; stamp = "9999"; await connect(f, "resume");
      ok("«Подключить файл»: разные данные — файл не тронут, программа спрашивает", f.writes === 0 && fstate === "exists" && D.org === "Другая");
      $("fmine").click(); await new Promise(r => setTimeout(r, 50)); ok("«Записать мою версию» — только по явному выбору", f.writes === 1 && JSON.parse(f.text).D.org === "Другая" && fstate === "ok");
      reset(); f = fake(full); D = fresh(); stamp = ""; undoStack = [JSON.stringify(D)]; await connect(f, "open");
      ok("после открытия файла «Отменить» не может записать в него прежние данные", JSON.stringify(D) === mine && undoStack.length === 0 && f.writes === 0);
      D = fresh(); await writeFile(); ok("пустые данные в подключённый заполненный файл не пишутся", f.writes === 0 && fstate === "exists");
      reset(); const nv = JSON.parse(full); nv.v = 99; nv.D.v = 99; f = fake(JSON.stringify(nv)); D = JSON.parse(mine); await connect(f, "open"); const st1 = fstate; await connect(f, "new");
      ok("файл от более новой программы не читается и не перезаписывается, фраза объясняет", st1 === "newer" && fstate === "newer" && f.writes === 0 && fh === null && /более новой версией/.test($("fstat").textContent));
      reset(); f = fake(""); await connect(f, "new"); ok("новый пустой файл записывается сразу", f.writes === 1 && JSON.stringify(JSON.parse(f.text).D) === mine && fstate === "ok");
      { reset(); D = JSON.parse(mine); stamp = mineStamp; const old = fake(full); old.isSameEntry = async o => o === old; await connect(old, "open"); const w0 = old.writes, nf = fake(""), pick = window.showSaveFilePicker;
        ui.view = "set"; render(); window.showSaveFilePicker = async () => old; $("tpl").click(); await new Promise(r => setTimeout(r, 50));
        ok("файл для другой организации нельзя записать поверх нынешнего файла", old.writes === w0 && fh === old && JSON.stringify(D) === mine && /другое имя/.test($("notes").textContent));
        window.showSaveFilePicker = async () => nf; $("tpl").click(); await new Promise(r => setTimeout(r, 50)); window.showSaveFilePicker = pick; const src = JSON.parse(mine);
        ok("файл для другой организации: открыт новый файл без работников и графика, смены и календарь на месте, прежний файл не тронут", fh === nf && fstate === "ok" && nf.writes === 1 && old.writes === w0 && old.text === full && !D.staff.length && !Object.keys(D.cells).length && !Object.keys(D.frozen).length && D.lock === null && D.org === "" && JSON.stringify(D.shifts) === JSON.stringify(src.shifts) && JSON.stringify(D.cal) === JSON.stringify(src.cal) && undoStack.length === 0 && /Открыт новый файл/.test($("notes").textContent));
        q('[data-add="w"]').click(); q('[data-del="w.0"]').click(); yes(); await new Promise(r => setTimeout(r, 400));
        ok("в новом файле работник удаляется, запись идёт только в новый файл", !D.staff.length && nf.writes > 1 && old.writes === w0 && old.text === full); }
      reset(); D = JSON.parse(mine); stamp = mineStamp; ui.view = "plan"; render();
    }
    ui.lang = "az"; for (const v of ["plan", "hours", "pay", "bal", "set", "help"]) { ui.view = v; render(); } ok("все экраны на азербайджанском без ошибок", $("err").style.display !== "block");
    const keys = o => Object.keys(o).sort().join(); ok("переводы полные", keys(T.az) === keys(T.ru) && keys(T.az.e) === keys(T.ru.e));
  } catch (e) { R.push("FAIL исключение: " + e.message); }
  localStorage.clear(); try { indexedDB.deleteDatabase(APP); } catch (e) {}
  show();
})();
