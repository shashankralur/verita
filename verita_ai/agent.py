"""A small agent: the AI asks to read or search code until it can explain an element."""
import re
import subprocess
from pathlib import Path

from ai import generate

CODE_FILES = ("*.js", "*.jsx", "*.ts", "*.tsx", "*.css")
MAX_STEPS = 4

PROMPT = """You explain what a UI element does, using only code you have seen.
Reply with exactly ONE line in one of these forms:
SEARCH <name to find in the code>
READ <file> <first line> <last line>
ANSWER <one or two sentences on what the element does>
Search or read if a function, variable or component is not shown yet.

Example:
User: src/A.jsx lines 5-5: <button onClick={save}>Save</button>
You: SEARCH save"""


def git(root, *args):
    return subprocess.run(
        ["git", *args], cwd=root, capture_output=True, encoding="utf-8", errors="replace"
    ).stdout


# The tools only see code files that Git tracks, so secrets such as .env stay unread
def read(root, files, name, start, end):
    if name not in files:
        return f"No such file: {name}"
    lines = (root / name).read_text(encoding="utf-8", errors="replace").split("\n")
    end = min(end, start + 39, len(lines))
    return "\n".join(f"{n}: {lines[n - 1]}" for n in range(max(start, 1), end + 1))[:1500]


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
        {"role": "user", "content": f"{name} lines {line}-{end}:\n{read(root, files, name, line, end)}"},
    ]
    steps, asked = [], set()

    for number in range(MAX_STEPS):
        reply = generate(messages, 120)
        command = re.search(r"^\W*(SEARCH|READ|ANSWER)\b[: ]*(.*)", reply, re.M | re.S)
        if not command:
            return {"answer": reply, "steps": steps}
        kind, rest = command.group(1), command.group(2).strip()
        if kind == "ANSWER":
            return {"answer": rest, "steps": steps}

        request = rest.split("\n")[0].strip().strip("`\"'")
        parts = request.split()
        if request in asked or not request:
            result = "You already have that."
        elif kind == "SEARCH":
            result = search(root, request)
            steps.append(f"Searched for {request}")
        elif len(parts) == 3 and parts[1].isdigit() and parts[2].isdigit():
            result = read(root, files, parts[0], int(parts[1]), int(parts[2]))
            if parts[0] in files:
                steps.append(f"Read {parts[0]}, lines {parts[1]} to {parts[2]}")
        else:
            result = "Use: READ <file> <first line> <last line>"
        asked.add(request)

        if number >= MAX_STEPS - 2:
            result += "\n\nYou must now reply with ANSWER."
        messages += [
            {"role": "assistant", "content": f"{kind} {request}"},
            {"role": "user", "content": result},
        ]

    return {"answer": "The AI could not finish its explanation.", "steps": steps}
