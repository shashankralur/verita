import os
import subprocess
from pathlib import Path

PROJECT = Path(os.environ.get("VERITA_PROJECT", ".")).resolve()


def line_history(file: str, line: int, end: int):
    path = (PROJECT / file).resolve()
    if not path.is_file():
        raise ValueError("File not found")
    if not 1 <= line <= end:
        raise ValueError("Invalid line range")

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
        ["git", "log", f"-L{line},{end}:{relative_path}",
         "--date=short", "--format=%x01%h%x09%an%x09%ad%x09%s"],
        cwd=project, capture_output=True, encoding="utf-8", errors="replace",
    )
    if result.returncode != 0:
        raise ValueError(result.stderr.strip())

    keys = ("commit", "author", "date", "message")
    commits = []
    for block in result.stdout.split("\x01")[1:]:
        header, _, patch = block.partition("\n")
        commit = dict(zip(keys, header.split("\t", 3)))
        # Keep only removed (-) and added (+) lines, which start after the first @@
        lines = patch.partition("\n@@")[2].split("\n")[1:]
        commit["diff"] = "\n".join(x for x in lines if x.startswith(("+", "-")))[:600]
        commits.append(commit)
    return commits
