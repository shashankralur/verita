from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from ai import summarize
from history import line_history
from rows import row_history

app = FastAPI()


@app.get("/verita-api/trace")
def trace(file: str, line: int, end: int):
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


class Row(BaseModel):
    file: str
    record: dict


@app.post("/verita-api/row")
def row(body: Row):
    try:
        return row_history(body.file, body.record)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
