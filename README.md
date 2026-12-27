## Frontend (http://localhost:5173)
    cd frontend
    npm install
    npm run dev

## Verita AI (http://localhost:8000)
    cd backend
    python -m venv .venv
    source .venv/bin/activate        # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    uvicorn app:app --reload

