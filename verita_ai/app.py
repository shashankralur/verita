from fastapi import FastAPI

app = FastAPI()


@app.get("/")
def hello():
    return {"message": "Hello from Verita backend"}

@app.get("/api/trace/{element}")
def trace(element:str):
    return {"message": f"Backend recieved: {element}"}