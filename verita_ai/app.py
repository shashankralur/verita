import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel

from agent import explain_element
from ai import summarize
from history import line_history

app = FastAPI()
# Answer only requests addressed to this machine
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


def check(file: str):
    """If VERITA_PROJECT is set, refuse files outside it."""
    project = os.environ.get("VERITA_PROJECT")
    if project and not Path(file).resolve().is_relative_to(Path(project).resolve()):
        raise HTTPException(status_code=400, detail="File is outside your project")


@app.get("/verita-api/trace")
def trace(file: str, line: int, end: int):
    check(file)
    try:
        history = line_history(file, line, end)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return {"file": file, "line": line, "end": end, "history": history}


class Change(BaseModel):
    diff: str


@app.post("/verita-api/explain")
def explain(change: Change):
    return {"summary": summarize(change.diff[:600])}


class Element(BaseModel):
    file: str
    line: int
    end: int


@app.post("/verita-api/agent")
def agent(element: Element):
    check(element.file)
    try:
        return explain_element(element.file, element.line, element.end)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
