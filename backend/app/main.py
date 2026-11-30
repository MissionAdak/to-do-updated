import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes.admin import router as admin_router
from app.routes.ai import router as ai_router
from app.routes.auth import router as auth_router
from app.routes.tasks import router as tasks_router

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
if not os.getenv("CORS_ORIGINS"):
    load_dotenv()

app = FastAPI(
    title="To-Do Application API",
    description="User and Admin Authentication APIs",
    version="1.0.0",
)

origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(tasks_router)
app.include_router(ai_router)


@app.get("/")
def home():
    return {"message": "To-Do Application API is running"}
