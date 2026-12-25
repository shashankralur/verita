from fastapi import FastAPI

app = FastAPI()


@app.get("/verita-api/trace")
def trace(file:str, line:int):
    return {"message": f"Backend received: {file}: line {line}"}
