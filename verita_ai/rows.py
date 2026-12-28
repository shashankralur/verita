"""Finds where a table row's data is written in the code, and its Git history."""
import json
import math
import re
import subprocess
from pathlib import Path

from history import line_history

DATA_FILES = ("*.js", "*.jsx", "*.ts", "*.tsx", "*.json")


def git(args, cwd):
    result = subprocess.run(
        ["git", *args], cwd=cwd, capture_output=True, encoding="utf-8", errors="replace"
    )
    if result.returncode != 0:
        raise ValueError(result.stderr.strip())
    return result.stdout


def blocks(text):
    """Yields (start_line, end_line, content) for every {...} block."""
    opened, quote, line, i = [], "", 1, 0
    while i < len(text):
        char = text[i]
        if char == "\n":
            line += 1
            if quote != "`":
                quote = ""  # normal quotes cannot span lines
        elif quote:
            if char == "\\":
                i += 1
            elif char == quote:
                quote = ""
        elif char in "\"'`":
            quote = char
        elif char == "{":
            opened.append((i, line))
        elif char == "}" and opened:
            start, start_line = opened.pop()
            yield start_line, line, text[start : i + 1]
        i += 1


def field_pattern(key, value):
    if isinstance(value, str):
        wanted = rf"""["'`]{re.escape(value)}["'`]"""
    else:
        wanted = re.escape(json.dumps(value)) + r"(?![\w.])"
    return rf"""(?<![\w])["']?{re.escape(key)}["']?\s*:\s*{wanted}"""


def find_record(root, record):
    fields = {k: v for k, v in record.items() if v is None or isinstance(v, (str, int, float))}
    if not fields:
        return []
    patterns = {k: re.compile(field_pattern(k, v)) for k, v in fields.items()}
    needed = max(1, math.ceil(len(fields) / 2))
    matches = []

    for name in git(["ls-files", "--", *DATA_FILES], root).splitlines():
        path = root / name
        if name.endswith("package-lock.json") or not path.is_file() or path.stat().st_size > 1_000_000:
            continue
        for start, end, content in blocks(path.read_text(encoding="utf-8", errors="replace")):
            found = [k for k, pattern in patterns.items() if pattern.search(content)]
            if len(found) >= needed and ("id" not in fields or "id" in found):
                matches.append((len(found), len(content), path, start, end))

    if not matches:
        return []
    # Most matching fields first, then the smallest block
    best = min(matches, key=lambda m: (-m[0], m[1]))
    return [m for m in matches if m[0] == best[0] and m[1] == best[1]]


def removed_rows(root, path):
    """Rows (identified by id) that were deleted from the data file."""
    log = git(["log", "-p", "--date=short", "--format=%x01%h%x09%an%x09%ad%x09%s", "--", str(path)], root)
    row_id = re.compile(r"""(?<![\w])["']?id["']?\s*:\s*["'`]?([\w-]+)""")
    removed = []
    for block in log.split("\x01")[1:]:
        header, _, patch = block.partition("\n")
        lines = patch.split("\n")
        old = {i: x[1:].strip() for x in lines if x.startswith("-") for i in row_id.findall(x)}
        new = {i for x in lines if x.startswith("+") for i in row_id.findall(x)}
        commit = dict(zip(("commit", "author", "date", "message"), header.split("\t", 3)))
        removed += [{**commit, "id": i, "text": text} for i, text in old.items() if i not in new]
    return removed[:5]


def row_history(file: str, record: dict):
    folder = Path(file).resolve().parent
    root = Path(git(["rev-parse", "--show-toplevel"], folder).strip())
    matches = find_record(root, record)

    if not matches:
        return {"note": "This row's data was not found in your code. It may come from an API or "
                        "database, or was changed while the app was running. Git cannot tell who changed it."}
    if len(matches) > 1:
        return {"note": "Several places in the code match this row, so Verita will not guess."}

    _, _, path, start, end = matches[0]
    return {
        "file": path.relative_to(root).as_posix(),
        "line": start,
        "end": end,
        "history": line_history(str(path), start, end),
        "removed": removed_rows(root, path) if "id" in record else [],
    }
