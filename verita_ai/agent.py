"""AI agent: the model picks names to search for, then explains the code it collected."""
import re
import subprocess
from pathlib import Path

from ai import generate

CODE_FILES = ("*.js", "*.jsx", "*.ts", "*.tsx")
MAX_SEARCHES = 3


def git(root, *args):
    return subprocess.run(
        ["git", *args], cwd=root, capture_output=True, encoding="utf-8", errors="replace"
    ).stdout


def snippet(root, name, start, end):
    lines = (root / name).read_text(encoding="utf-8", errors="replace").split("\n")
    start, end = max(start, 1), min(end, len(lines))
    return f"--- {name} lines {start}-{end}\n" + "\n".join(lines[start - 1:end])[:900]


def definition(root, name, number):
    """The whole declaration: lines from here until its brackets close (at most 15)."""
    lines = (root / name).read_text(encoding="utf-8", errors="replace").split("\n")
    depth, end = 0, number
    for end in range(number, min(number + 15, len(lines) + 1)):
        depth += sum(lines[end - 1].count(c) for c in "([{") - sum(lines[end - 1].count(c) for c in ")]}")
        if depth <= 0:
            break
    return snippet(root, name, number, end)


def search(root, word):
    """Where a name is declared and used, without unrelated neighbouring lines."""
    found = git(root, "grep", "-n", "-w", "-F", "-e", word, "--", *CODE_FILES).splitlines()
    declares = re.compile(rf"\b(const|let|var|function|class)\b[^=(]*\b{word}\b")
    declarations, uses = [], []
    for match in found:
        name, number, text = match.split(":", 2)
        if text.lstrip().startswith("import"):
            continue
        if declares.search(text):
            declarations.append(definition(root, name, int(number)))
        else:
            uses.append(f"{name}:{number}: {text.strip()[:160]}")
    return "\n".join(declarations[:2] + uses[:4])


def explain_element(file: str, line: int, end: int):
    path = Path(file).resolve()
    top = git(path.parent, "rev-parse", "--show-toplevel").strip()
    if not top:
        raise ValueError("File is not in a Git repository")
    root = Path(top)
    name = path.relative_to(root).as_posix()
    if name not in git(root, "ls-files", "--", *CODE_FILES).splitlines():
        raise ValueError("Commit this file first")

    clicked = snippet(root, name, line, min(end, line + 30))
    collected, searched, steps, log = [clicked], set(), [f"Read {name}, line {line}"], []

    # 1. The model chooses what else to look at
    for _ in range(MAX_SEARCHES):
        context = "\n".join(collected)
        reply = generate([
            {"role": "system", "content": "You are reading code to learn what the clicked element does. "
                                          "Reply with ONE function or variable name from the code that you "
                                          "need to look up, or DONE. Reply with the name only."},
            {"role": "user", "content": f"{context}\n\nAlready looked up: {', '.join(searched) or 'nothing'}"},
        ], 12)

        words = re.findall(r"[A-Za-z_]\w*", reply)
        word = next((w for w in words if w not in searched and re.search(rf"\b{w}\b", context)), None)
        if "DONE" in words or not word:
            log.append({"ai": reply, "result": "No more searching"})
            break
        searched.add(word)
        result = search(root, word)
        log.append({"ai": reply, "result": result or "Nothing found"})
        steps.append(f"Searched for {word}")
        if result:
            collected.append(result)

    # 2. The model explains, using only what was collected
    related = "\n".join(collected[1:]) or "none"
    answer = generate([
        {"role": "system", "content": "Explain ONE clicked element in two short simple sentences: what it shows, "
                                      "and what happens on click only if it has onClick itself. "
                                      "Ignore all other elements in the related code."},
        # The clicked element comes last, so a small model does not lose track of it
        {"role": "user", "content": f"RELATED CODE:\n{related}\n\nCLICKED ELEMENT (explain only this):\n{clicked}"},
    ], 100)
    log.append({"ai": answer, "result": "Final answer"})

    return {"answer": answer or "The AI gave no answer.", "steps": steps, "log": log}
