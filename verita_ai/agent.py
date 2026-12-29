"""AI agent: it gets a file and line, then searches and reads the code by itself."""
import re
import subprocess
from pathlib import Path

from ai import generate

CODE_FILES = ("*.js", "*.jsx", "*.ts", "*.tsx", "*.css")
MAX_TURNS = 10

PROMPT = """You explain what a clicked UI element does, using only code you have read.
Reply with exactly ONE line:
READ <file> <first line> <last line>
SEARCH <name to find in the code>
ANSWER <two simple sentences on what happens when the user uses this element>
First READ the clicked lines. Then SEARCH for functions, variables or components you need."""


def git(root, *args):
    return subprocess.run(
        ["git", *args], cwd=root, capture_output=True, encoding="utf-8", errors="replace"
    ).stdout


# The two tools only see code files that Git tracks, so files such as .env stay unread
def read(root, files, name, start, end):
    if name not in files:
        return f"No such file: {name}"
    lines = (root / name).read_text(encoding="utf-8", errors="replace").split("\n")
    start = max(start, 1)
    end = min(end, start + 39, len(lines))
    return "\n".join(f"{n}: {lines[n - 1]}" for n in range(start, end + 1))[:1500]


def search(root, text):
    found = git(root, "grep", "-n", "-F", "-e", text, "--", *CODE_FILES)
    return "\n".join(line[:160] for line in found.splitlines()[:12]) or "Nothing found"


def explain_element(file: str, line: int, end: int):
    path = Path(file).resolve()
    top = git(path.parent, "rev-parse", "--show-toplevel").strip()
    if not top:
        raise ValueError("File is not in a Git repository")
    root = Path(top)
    files = set(git(root, "ls-files", "--", *CODE_FILES).splitlines())
    name = path.relative_to(root).as_posix()
    if name not in files:
        raise ValueError("Commit this file first")

    messages = [
        {"role": "system", "content": PROMPT},
        {"role": "user", "content": f"The user clicked: file {name}, lines {line} to {end}."},
    ]
    log, steps, has_read = [], [], False

    for turn in range(MAX_TURNS):
        reply = generate(messages, 150)
        command = re.search(r"^\W*(READ|SEARCH|ANSWER)\b[: ]*(.*)", reply, re.M | re.S)
        kind = command.group(1) if command else ""
        rest = command.group(2).strip() if command else ""
        request = rest.split("\n")[0].strip().strip("`\"'")
        parts = request.split()

        if kind == "ANSWER" and has_read and rest:
            log.append({"ai": reply, "result": "Finished"})
            return {"answer": rest, "steps": steps, "log": log}

        if kind == "READ" and len(parts) == 3 and parts[1].isdigit() and parts[2].isdigit():
            result = read(root, files, parts[0], int(parts[1]), int(parts[2]))
            if parts[0] in files:
                has_read = True
                steps.append(f"Read {parts[0]}, lines {parts[1]} to {parts[2]}")
        elif kind == "SEARCH" and request:
            result = search(root, request)
            steps.append(f"Searched for {request}")
        elif kind == "ANSWER":
            result = "Read the clicked lines before you answer."
        else:
            result = "Reply with one line starting with READ, SEARCH or ANSWER."

        if turn >= MAX_TURNS - 2:
            result += "\n\nYou must now reply with ANSWER."
        log.append({"ai": reply, "result": result})
        messages += [
            {"role": "assistant", "content": reply},
            {"role": "user", "content": result},
        ]

    return {"answer": "The AI could not finish. See the console log.", "steps": steps, "log": log}
