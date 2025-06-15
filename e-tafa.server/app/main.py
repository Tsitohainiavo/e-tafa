from fastapi import FastAPI
from app.routers import auth, conversation
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="E-Tafa API")

# Configurer CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost"],  # URL de votre frontend React
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(conversation.router)

@app.get("/")
async def root():
    return {"message": "Bienvenue sur l'API E-Tafa"}