# -*- coding: utf-8 -*-
"""Сборка программы в один файл: dist/index.html = src/app.html + src/core.js + src/calendars.json.

Запуск:  python build.py
Данных пользователей в сборке нет: они лежат в файле данных (.json) у пользователя.
"""
import hashlib
import io
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
read = lambda *p: io.open(os.path.join(HERE, *p), encoding="utf-8").read()
VERSION = read("VERSION").strip()


def build():
    core, app = read("src", "core.js"), read("src", "app.html")
    cals = {y: {k: v for k, v in c.items() if k != "source"} for y, c in json.loads(read("src", "calendars.json")).items()}
    digest = hashlib.sha256((core + app + json.dumps(cals, sort_keys=True)).encode("utf-8")).hexdigest()[:8]
    for mark in ("/*__CORE__*/", "__CALENDARS__", "__BUILD__"):
        assert app.count(mark) == 1, mark
    html = app.replace("/*__CORE__*/", core).replace("__CALENDARS__", json.dumps(cals, ensure_ascii=False)).replace("__BUILD__", f"{VERSION} ({digest})")
    out = os.path.join(HERE, "dist", "index.html")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    io.open(out, "w", encoding="utf-8", newline="\n").write(html)
    # номер версии для проверки обновлений: программа читает этот файл по ссылке раз в день
    io.open(os.path.join(HERE, "dist", "version.json"), "w", encoding="utf-8", newline="\n").write(json.dumps({"version": VERSION}) + "\n")
    return out, len(html), f"{VERSION} ({digest})"


if __name__ == "__main__":
    print("saved %s; %d bytes; version %s" % build())
