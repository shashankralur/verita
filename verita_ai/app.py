from fastapi import FastAPI, HTTPException

from history import line_history

app = FastAPI()


@app.get("/verita-api/trace")
def trace(file: str, line: int, end: int):
    try:
        history = line_history(file, line, end)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return {"file": file, "line": line, "end": end, "history": history}
