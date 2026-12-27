import os
import subprocess
from difflib import SequenceMatcher
from pathlib import Path

PROJECT = Path(os.environ.get("VERITA_PROJECT", ".")).resolve()


def similarity(old: str, new: str) -> float:
    return SequenceMatcher(None, old.strip(), new.strip()).ratio()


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
    # Git groups neighbouring changes together, so follow only the clicked lines
    tracked = path.read_text(encoding="utf-8", errors="replace").split("\n")[line - 1:end]
    commits = []

    for block in result.stdout.split("\x01")[1:]:
        header, _, patch = block.partition("\n")
        lines = patch.partition("\n@@")[2].split("\n")[1:]
        removed = [x[1:] for x in lines if x.startswith("-")]
        added = [x[1:] for x in lines if x.startswith("+")]

        diff = []
        for new in added:
            if new not in tracked:
                continue  # a neighbouring line, not the clicked one
            tracked.remove(new)
            old = max(removed, key=lambda x: similarity(x, new), default=None)
            if old is not None and similarity(old, new) >= 0.4:
                removed.remove(old)
                tracked.append(old)
                diff.append("-" + old)
            diff.append("+" + new)

        if diff:
            commit = dict(zip(keys, header.split("\t", 3)))
            commit["diff"] = "\n".join(diff)[:600]
            commits.append(commit)

    return commits
