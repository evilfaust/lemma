#!/usr/bin/env python3
"""Инструменты Lemma для Гермеса в разделе «Гермес» (MCP по stdio, без зависимостей).

Гермес в профиле `lemma-chat` не имеет ни терминала, ни файлов, ни сети — только
команды из TOOLS. Каждая запускает готовый lemma_training.py его навыка с
проверенными аргументами.

🚨 Здесь только чтение. Команды навыка, которые что-то записывают, сюда не
добавлять: в переписке изменения предлагаются черновиком, а делает их учитель.
"""

import json
import os
from pathlib import Path
import pwd
import subprocess
import sys

HOME = Path(pwd.getpwuid(os.getuid()).pw_dir)
CLI = os.environ.get("LEMMA_CLI", str(HOME / ".hermes/skills/lemma-training/scripts/lemma_training.py"))
MAX_TEXT = 45_000  # длиннее — модель теряет суть, а память малины не бесконечна
TIMEOUT = 90

EXAMS = ["ege_base", "ege_profile", "oge"]
TRY = {"type": "string", "enum": ["first", "best", "latest"], "description": "какую сдачу брать: первую, лучшую, последнюю"}
DAY = {"type": "string", "pattern": r"^\d{4}-\d{2}-\d{2}$", "description": "ГГГГ-ММ-ДД"}
GROUP = {"type": "string", "description": "ID или название класса, как в classes"}
TOPIC = {"type": "string", "description": "название темы журнала, как в journal_topics"}
STUDENT = {"type": "string", "description": "имя и фамилия ученика"}
WORK = {"type": "string", "description": "ID работы"}
SERIES = {"type": "string", "description": "класс, название или ID из homework_series"}


def text(description):
    return {"type": "string", "description": description}


def number(description, low=1, high=50):
    return {"type": "integer", "minimum": low, "maximum": high, "description": description}


# имя: (команда навыка, описание, аргументы по порядку, обязательные, {необязательный: флаг})
TOOLS = {
    "classes": ("groups", "Классы и группы учителя.", {}, [], {}),
    "find_works": ("works", "Найти работы учителя по части названия, классу или уровню. Архивные не входят.",
                   {"title": text("часть названия"), "grade": number("класс, 5–11", 1, 11),
                    "level": {"type": "string", "enum": ["base", "profile", "school"]}}, [],
                   {"grade": "--class", "level": "--level"}),
    "work": ("inspect", "Состав работы: варианты и задачи с условиями и ответами.", {"work": WORK}, ["work"], {}),
    "work_issues": ("issues", "Выдачи работы: кому, срок, сколько начали и сдали.", {"work": WORK}, ["work"], {}),
    "work_results": ("work-results", "Кто сдал работу, баллы и ответы по заданиям.", {"work": WORK, "mode": TRY}, ["work"],
                     {"mode": "--mode"}),
    "journal_topics": ("journal-topics", "Темы журнала класса.", {"group": GROUP}, ["group"], {}),
    "journal_status": ("journal-status", "Кто сдал работы темы, кто должен, баллы. Подробно об одном — со student.",
                       {"group": GROUP, "topic": TOPIC, "student": STUDENT}, ["group", "topic"], {"student": "--student"}),
    "journal_answers": ("journal-answers", "Разбор ответов темы: какие номера не решили, частые неверные ответы, слабые подтемы.",
                        {"group": GROUP, "topic": TOPIC, "student": STUDENT, "mode": TRY}, ["group", "topic"],
                        {"student": "--student", "mode": "--mode"}),
    "journal_reminders": ("journal-reminders", "Тексты напоминаний тем, кто не сдал работы темы. Никому не отправляются.",
                          {"group": GROUP, "topic": TOPIC}, ["group", "topic"], {}),
    "student_card": ("student", "Карточка ученика: работы, темы, отметки, посещаемость, долги. По умолчанию за 60 дней.",
                     {"student": STUDENT, "start": DAY, "end": DAY}, ["student"], {"start": "--from", "end": "--to"}),
    "homework_series": ("homework-series", "Наборы домашних тестов по классам.", {}, [], {}),
    "homework_status": ("homework-status", "Кто сдал последние домашние тесты и у кого долги.",
                        {"series": SERIES, "last": number("сколько последних тестов")}, ["series"], {"last": "--last"}),
    "homework_analytics": ("homework-analytics", "Как класс или ученик справляется с домашними тестами: номера, подтемы, повторяющиеся ошибки.",
                           {"series": SERIES, "student": STUDENT, "start": DAY, "end": DAY}, ["series"],
                           {"student": "--student", "start": "--from", "end": "--to"}),
    "homework_coverage": ("homework-coverage", "Какие подтемы уже были в домашних тестах.", {"series": SERIES}, ["series"], {}),
    "lessons": ("lessons", "Уроки дня.", {"day": DAY, "group": GROUP}, ["day"], {}),
    "digest": ("digest", "Сводка дня по всем классам.", {"mode": {"type": "string", "enum": ["morning", "evening"]}, "day": DAY},
               ["mode"], {"day": "--day"}),
    "topics": ("topics", "Темы и подтемы банка задач с их ID.",
               {"exam": {"type": "string", "enum": EXAMS}, "number": number("номер задания", 1, 30)}, ["exam"], {}),
    "bank": ("bank", "Задачи банка из одной подтемы: код, условие, ответ, сложность. ID темы и подтемы — из topics.",
             {"topic": text("ID темы"), "subtopic": text("ID подтемы"), "contains": text("часть условия"),
              "offset": number("пропустить первые", 0, 2000)}, ["topic", "subtopic"], {"contains": None, "offset": None}),
    "task": ("task", "Задача банка по коду, например Б16-034.", {"code": text("код задачи")}, ["code"], {}),
    "similar_tasks": ("parallel-candidates", "Похожие задачи банка к каждому номеру работы.",
                      {"work": WORK, "variant": number("вариант-образец"), "limit": number("сколько на номер", 1, 8)}, ["work"],
                      {"variant": "--variant", "limit": "--limit"}),
    "revision_tasks": ("revision-candidates", "Слабые места класса по теме журнала и задачи банка к ним.",
                       {"group": GROUP, "topic": TOPIC}, ["group", "topic"], {}),
}
LONG = {"solution_md", "explanation_md", "images", "image", "image_url", "collectionId", "has_image", "collectionName"}
BANK_PAGE = 40


def check(name, args):
    """Аргументы по схеме: модель могла прочитать чужой текст, поэтому доверия к ним нет."""
    _, _, fields, required, _ = TOOLS[name]
    clean = {}
    for key, value in (args or {}).items():
        if key not in fields:
            raise ValueError(f"Нет такого аргумента: {key}.")
        if value in (None, ""):
            continue
        rule = fields[key]
        if rule["type"] == "integer":
            if isinstance(value, bool) or not isinstance(value, int) or not rule["minimum"] <= value <= rule["maximum"]:
                raise ValueError(f"{key}: целое число от {rule['minimum']} до {rule['maximum']}.")
        elif not isinstance(value, str) or len(value) > 300 or "\0" in value:
            raise ValueError(f"{key}: строка до 300 знаков.")
        elif "enum" in rule and value not in rule["enum"]:
            raise ValueError(f"{key}: одно из {', '.join(rule['enum'])}.")
        clean[key] = value
    missing = [key for key in required if key not in clean]
    if missing:
        raise ValueError(f"Не хватает: {', '.join(missing)}.")
    return clean


def command(name, args):
    """Командная строка навыка: значение никогда не станет флагом («--флаг=значение», остальное после «--»)."""
    base, _, fields, _, flags = TOOLS[name]
    line, rest = [base], []
    for key in fields:
        if key not in args or flags.get(key, "") is None:
            continue
        if key in flags:
            line.append(f"{flags[key]}={args[key]}")
        else:
            rest.append(str(args[key]))
    if name == "find_works":
        line.append("--active")
    return line + (["--", *rest] if rest else [])


def slim(value):
    if isinstance(value, dict):
        return {key: slim(item) for key, item in value.items() if key not in LONG and item not in (None, "", [], {})}
    if isinstance(value, list):
        return [slim(item) for item in value]
    return value


def shape(name, args, data):
    note = ""
    if name == "find_works" and len(data) > 60:
        note, data = f"Показаны первые 60 из {len(data)}: уточни название или класс.", data[:60]
    if name == "bank":
        part = args.get("contains", "").lower()
        rows = [row for row in data if part in row["statement_md"].lower()]
        start = args.get("offset", 0)
        data = rows[start:start + BANK_PAGE]
        if len(rows) > start + BANK_PAGE:
            note = f"Всего {len(rows)}, дальше — offset {start + BANK_PAGE}."
    return slim(data), note


def run(name, args):
    args = check(name, args)
    done = subprocess.run([sys.executable, "-I", CLI, *command(name, args)], capture_output=True, text=True, timeout=TIMEOUT,
                          cwd=HOME, stdin=subprocess.DEVNULL,
                          env={"HOME": str(HOME), "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1"})
    if done.returncode:
        lines = done.stderr.strip().splitlines()
        raise ValueError(lines[-1][-500:] if lines else "Lemma не ответила.")
    data, note = shape(name, args, json.loads(done.stdout))
    out = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if len(out) > MAX_TEXT:
        out, note = out[:MAX_TEXT], f"Ответ обрезан: всего {len(out)} знаков. Уточни запрос. {note}"
    return f"{note}\n{out}".strip()


def handle(message):
    method, params = message.get("method"), message.get("params") or {}
    if method == "initialize":
        return {"protocolVersion": params.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}},
                "serverInfo": {"name": "lemma", "version": "1"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [{
            "name": name, "description": description,
            "inputSchema": {"type": "object", "properties": fields, "required": required, "additionalProperties": False},
            "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
        } for name, (_, description, fields, required, _) in TOOLS.items()]}
    if method == "tools/call":
        try:
            if params.get("name") not in TOOLS:
                raise ValueError("Нет такого инструмента.")
            return {"content": [{"type": "text", "text": run(params["name"], params.get("arguments"))}]}
        except subprocess.TimeoutExpired:
            error = "Lemma не ответила за полторы минуты."
        except Exception as problem:  # сбой одного запроса не должен ронять сервер
            error = str(problem) or type(problem).__name__
        return {"content": [{"type": "text", "text": error}], "isError": True}
    raise LookupError(method)


def main():
    for line in sys.stdin:
        try:
            message = json.loads(line)
        except ValueError:
            continue
        if "id" not in message or "method" not in message:
            continue
        reply = {"jsonrpc": "2.0", "id": message["id"]}
        try:
            reply["result"] = handle(message)
        except LookupError:
            reply["error"] = {"code": -32601, "message": "Метод не поддерживается"}
        sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
