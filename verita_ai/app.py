from fastapi import FastAPI, HTTPException
from history import line_history
app = FastAPI()


@app.get("/verita-api/trace")
def trace(file:str, line:int):
    try: 
        return {"file": file, "line": line, "history": line_history(file, line)}
    except Exception as error:
        raise HTTPException(status_code=400, detail=str(error))
