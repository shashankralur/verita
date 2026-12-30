from fastapi import FastAPI

app = FastAPI()


@app.post("/verita-api/agent")
def agent():
    return {"message": "Agent is not built yet"}
