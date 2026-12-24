import os
import subprocess
from pathlib import Path

PROJECT = Path(os.environ.get("VERITA_PROJECT", ".")).resolve()


def line_history(file: str, line: int):
    path = (PROJECT / file).resolve()
    if not path.is_relative_to(PROJECT) or not path.is_file():
        raise ValueError("File not found in the project")

    result = subprocess.run(
        ["git", "log", f"-L{line},{line}:{path.relative_to(PROJECT).as_posix()}",
         "--date=short", "--format=%x01%h%x09%an%x09%ad%x09%s"],
        cwd=PROJECT, capture_output=True, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0:
        raise ValueError(result.stderr.strip())

    keys = ("commit", "author", "date", "message")
    return [
        dict(zip(keys, row[1:].split("\t", 3)))
        for row in result.stdout.split("\n")
        if row.startswith("\x01")
    ]
