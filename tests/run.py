# -*- coding: utf-8 -*-
"""Полная проверка: тесты ядра (Node), сборка, сценарий экрана в браузере без окна (Edge или Chrome).

Запуск из корня проекта:  python tests/run.py
Код возврата 0 — всё прошло. Запись в файл данных через диалог браузера автоматически не проверяется — см. docs/testing.md.
"""
import http.server
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import build  # noqa: E402

BROWSERS = [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    print("== ядро (node --test)")
    r = subprocess.run(["node", "--test", "--test-reporter=tap", os.path.join(ROOT, "tests", "core.test.js")], capture_output=True, text=True, encoding="utf-8")
    tail = [x for x in r.stdout.splitlines() if re.match(r"^# (tests|pass|fail) ", x)]
    print("\n".join(tail))
    if r.returncode:
        print(r.stdout[-4000:])
        return 1
    print("== сборка")
    out, size, ver = build.build()
    print(f"{out}; {size} байт; версия {ver}")
    print("== экран (браузер без окна)")
    exe = next((b for b in BROWSERS if os.path.exists(b)), None)
    if not exe:
        print("браузер не найден — проверка экрана пропущена")
        return 1
    tmp = tempfile.mkdtemp(prefix="shift-planner-ui-")      # каждый запуск — своя папка вне проекта: застрявший профиль браузера не мешает следующему запуску
    html = io.open(out, encoding="utf-8").read()
    marker = "render();\n</script>"
    assert html.count(marker) == 1
    got = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            got.append(self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8"))
            self.send_response(204); self.end_headers()

        def log_message(self, *a):
            pass

    srv = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    test = "const REPORT_URL = 'http://127.0.0.1:%d/';\n" % srv.server_address[1] + io.open(os.path.join(ROOT, "tests", "ui.test.js"), encoding="utf-8").read()
    page = os.path.join(tmp, "ui.html")
    io.open(page, "w", encoding="utf-8").write(html.replace(marker, "render();\n" + test + "</script>"))
    proc = subprocess.Popen([exe, "--headless=new", "--disable-gpu", "--user-data-dir=" + os.path.join(tmp, "profile"), "file:///" + page.replace("\\", "/")],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    end = time.time() + 60
    while not got and time.time() < end:
        time.sleep(0.2)
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()
    srv.shutdown()
    lines = got[-1].strip().splitlines() if got else []
    bad = [x for x in lines if not x.startswith("PASS")]
    print(f"шагов: {len(lines)}, не прошло: {len(bad)}")
    for x in bad:
        print("  " + x)
    if not lines:
        print("сценарий не дал результата за 60 секунд")
    time.sleep(1)
    shutil.rmtree(tmp, ignore_errors=True)
    return 1 if bad or not lines else 0


if __name__ == "__main__":
    sys.exit(main())
