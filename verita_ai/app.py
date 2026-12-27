from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from history import line_history
from ai import summarize
app = FastAPI()

@app.get("/verita-api/trace")
def trace(file: str, line: int, end: int):
    try:
        history = line_history(file, line, end)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return {"file": file, "line": line, "end": end, "history": history}


class Commit(BaseModel):
    author: str
    date: str
    message: str
    about: str
    diff: str = ""

class Explain(BaseModel):
    commits: list[Commit]

@app.post("/verita-api/explain")
def explain(body: Explain):
    return {"summary": summarize([c.model_dump() for c in body.commits[:3]])}