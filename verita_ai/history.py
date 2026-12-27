import os
import subprocess
from pathlib import Path

PROJECT = Path(os.environ.get("VERITA_PROJECT", ".")).resolve()


def line_history(file: str, line: int):
    requested_path = Path(file).expanduser()
    path = requested_path.resolve() if requested_path.is_absolute() else (PROJECT / requested_path).resolve()
    if not path.is_file():
        raise ValueError("File not found in the project")

    result = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=path.parent,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        raise ValueError("File is not in a Git repository")
    project = Path(result.stdout.strip()).resolve()
    relative_path = path.relative_to(project).as_posix()

    changed = subprocess.run(
        ["git", "diff", "--quiet", "HEAD", "--", relative_path],
        cwd=project,
    )
    if changed.returncode != 0:
        raise ValueError("File has uncommitted changes, commit them first")
    
    result = subprocess.run(
        ["git", "log", f"-L{line},{line}:{relative_path}",
         "--date=short", "--format=%x01%h%x09%an%x09%ad%x09%s"],
        cwd=project, capture_output=True, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0:
        raise ValueError(result.stderr.strip())

    keys = ("commit", "author", "date", "message")
    return [
        dict(zip(keys, row[1:].split("\t", 3)))
        for row in result.stdout.split("\n")
        if row.startswith("\x01")
    ]
