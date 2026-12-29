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


def search(root, word):
    """Code around the lines that use a name. Only files tracked by Git are searched."""
    found = git(root, "grep", "-n", "-w", "-F", "-e", word, "--", *CODE_FILES).splitlines()
    parts, covered = [], []
    for match in found:
        name, number, text = match.split(":", 2)
        number = int(number)
        if text.lstrip().startswith("import") or any(f == name and abs(n - number) < 8 for f, n in covered):
            continue
        covered.append((name, number))
        parts.append(snippet(root, name, number - 2, number + 6))
        if len(parts) == 3:
            break
    return "\n".join(parts)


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
    answer = generate([
        {"role": "system", "content": "In two short simple sentences, say what happens when a user uses the "
                                      "CLICKED element. Use only the code shown. Do not mention file names."},
        {"role": "user", "content": "CLICKED:\n" + clicked + "\n\nRELATED CODE:\n" + "\n".join(collected[1:])},
    ], 120)
    log.append({"ai": answer, "result": "Final answer"})

    return {"answer": answer or "The AI gave no answer.", "steps": steps, "log": log}
