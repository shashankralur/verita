from fastapi import FastAPI

app = FastAPI()


@app.get("/verita-api/trace")
def trace(name: str):
    return {"message": f"Backend received: {name}"}
