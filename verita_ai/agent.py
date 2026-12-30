"""AI agent: the AI decides what to look up, the AST finds it, Python reads the code."""
import json
import re
import subprocess
from pathlib import Path

from ai import generate

ANALYZER = Path(__file__).resolve().parent.parent / "frontend" / "analyze.js"
MAX_LOOKUPS = 5
MAX_CONTEXT = 5000  # characters of related code, to suit a small model


def git(folder, *args):
    return subprocess.run(
        ["git", *args], cwd=folder, capture_output=True, encoding="utf-8", errors="replace"
    ).stdout.strip()


def analyze(*args):
    result = subprocess.run(
        ["node", str(ANALYZER), *map(str, args)], capture_output=True, encoding="utf-8", timeout=60
    )
    if result.returncode != 0:
        print(result.stderr)
        raise ValueError("Code analysis failed. See the backend terminal.")
    return json.loads(result.stdout)


def read(root, name, start, end):
    lines = (root / name).read_text(encoding="utf-8", errors="replace").split("\n")
    end = min(end, start + 29, len(lines))
    return f"--- {name} lines {start}-{end}\n" + "\n".join(lines[start - 1:end])


def describe(root, info):
    """Turns what the AST found into text for the AI."""
    parts = [f"{info['name']} is a {info['kind']}.", read(root, info["file"], info["line"], info["end"])]
    parts += [read(root, r["file"], r["line"], r["end"]) for r in info["related"]]
    for title, places in (("Used at", info["uses"]), ("Given its value at", info["passedFrom"])):
        if places:
            parts.append(title + ":\n" + "\n".join(f"{p['file']}:{p['line']} {p['text']}" for p in places[:5]))
    for title, items in (("Calls", info["calls"]), ("API calls", info["api"]), ("Renders", info["renders"])):
        if items:
            parts.append(f"{title}: {', '.join(items)}")
    return "\n".join(parts)[:1800]


def explain_element(file: str, line: int, end: int):
    path = Path(file).resolve()
    top = git(path.parent, "rev-parse", "--show-toplevel")
    if not top:
        raise ValueError("File is not in a Git repository")
    root = Path(top)
    name = path.relative_to(root).as_posix()
    if not git(root, "ls-files", "--", name):
        raise ValueError("Commit this file first")

    clicked = read(root, name, line, end)
    # Names the AI may look up. Each remembers where it was seen, so the right one is found.
    choices = {c["name"]: c for c in analyze("names", path, line, end)}
    looked, related, log = [], [], []
    steps = [f"Read {name}, line {line}"]

    while choices and len(looked) < MAX_LOOKUPS and sum(map(len, related)) < MAX_CONTEXT:
        options = ", ".join(choices)
        ending = "Reply with one name, or DONE if you can already explain." if looked else "Reply with one name."
        reply = generate([
            {"role": "system", "content": "You investigate what a clicked UI element does. "
                                          "Choose which name to look up next."},
            {"role": "user", "content": "\n\n".join([*related, "CLICKED ELEMENT:\n" + clicked])
                                        + f"\n\nYou can look up: {options}\n{ending}"},
        ], 12)

        words = re.findall(r"[A-Za-z_$][\w$]*", reply)
        word = next((w for w in words if w in choices), None)
        if not word:
            log.append({"ai": reply, "result": "No more lookups"})
            break

        seen = choices.pop(word)
        looked.append(word)
        info = analyze("lookup", root / seen["file"], seen["line"], word)
        if not info["found"]:
            log.append({"ai": reply, "result": "Nothing found"})
            continue

        text = describe(root, info)
        related.append(text)
        steps.append(f"Looked up {word} in {info['file']}")
        log.append({"ai": reply, "result": text})
        for item in info["next"]:
            if item["name"] not in looked:
                choices.setdefault(item["name"], item)

    answer = generate([
        {"role": "system", "content": "Explain ONE clicked element in two or three short simple sentences: "
                                      "what it shows, and what happens on click only if it has onClick itself. "
                                      "Use only the code shown. Ignore other elements in the related code."},
        {"role": "user", "content": "RELATED CODE:\n" + ("\n\n".join(related) or "none")
                                    + "\n\nCLICKED ELEMENT (explain only this):\n" + clicked},
    ], 150)
    log.append({"ai": answer, "result": "Final answer"})

    return {"answer": answer or "The AI gave no answer.", "steps": steps, "log": log}
