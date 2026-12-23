# Verita (basic setup)

Nothing is linked yet. Each part runs on its own.
Set up Artifactory first: https://dev.lilly.com/docs/platforms-and-tools/artifactory

## Frontend (http://localhost:5173)
    cd frontend
    npm install
    npm run dev

## Backend (http://localhost:8000)
    cd backend
    python -m venv .venv
    source .venv/bin/activate        # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    uvicorn app:app --reload

## AI
    python backend/ai.py
