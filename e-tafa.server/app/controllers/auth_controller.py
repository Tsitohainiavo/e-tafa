from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from passlib.context import CryptContext
from jose import JWTError, jwt
from datetime import datetime, timedelta
from typing import Optional
from app.config.database import get_db
from app.models.user import UserCreate, UserInDB
import os
from dotenv import load_dotenv

load_dotenv()

SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = os.getenv("ALGORITHM")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES"))

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/token")  # Ajusté pour correspondre au préfixe /auth

class AuthController:
    def __init__(self):
        self.router = APIRouter()  # Initialisation du routeur FastAPI
        self.router.post("/signup")(self.signup)
        self.router.post("/token")(self.login)

    async def signup(self, user: UserCreate, db=Depends(get_db)):
        # Vérifier si l'utilisateur existe déjà
        query = "SELECT user_id FROM users WHERE email = :email OR username = :username"
        existing_user = await db.fetch_one(query, values={"email": user.email, "username": user.username})
        if existing_user:
            raise HTTPException(status_code=400, detail="Email ou nom d'utilisateur déjà utilisé")

        # Hacher le mot de passe
        hashed_password = pwd_context.hash(user.password)

        # Insérer l'utilisateur dans la base de données
        query = """
            INSERT INTO users (username, password_hash, email, default_language)
            VALUES (:username, :password_hash, :email, :default_language)
            RETURNING user_id, username, email, default_language, created_at
        """
        values = {
            "username": user.username,
            "password_hash": hashed_password,
            "email": user.email,
            "default_language": user.default_language
        }
        new_user = await db.fetch_one(query, values=values)

        return {
            "user_id": new_user["user_id"],
            "username": new_user["username"],
            "email": new_user["email"],
            "default_language": new_user["default_language"],
            "created_at": new_user["created_at"]
        }

    async def login(self, username: str, password: str, db=Depends(get_db)):
        # Rechercher l'utilisateur
        query = "SELECT * FROM users WHERE username = :username"
        user = await db.fetch_one(query, values={"username": username})

        if not user or not pwd_context.verify(password, user["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Nom d'utilisateur ou mot de passe incorrect",
                headers={"WWW-Authenticate": "Bearer"},
            )

        # Créer un token JWT
        access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
        access_token = self.create_access_token(
            data={"sub": user["username"]}, expires_delta=access_token_expires
        )

        return {
            "access_token": access_token,
            "token_type": "bearer",
            "user": {
                "user_id": user["user_id"],
                "username": user["username"],
                "email": user["email"],
                "default_language": user["default_language"]
            }
        }

    def create_access_token(self, data: dict, expires_delta: Optional[timedelta] = None):
        to_encode = data.copy()
        if expires_delta:
            expire = datetime.utcnow() + expires_delta
        else:
            expire = datetime.utcnow() + timedelta(minutes=15)
        to_encode.update({"exp": expire})
        encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
        return encoded_jwt

    async def get_current_user(self, token: str = Depends(oauth2_scheme), db=Depends(get_db)):
        credentials_exception = HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Impossible de valider les identifiants",
            headers={"WWW-Authenticate": "Bearer"},
        )
        try:
            payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
            username: str = payload.get("sub")
            if username is None:
                raise credentials_exception
        except JWTError:
            raise credentials_exception

        query = "SELECT * FROM users WHERE username = :username"
        user = await db.fetch_one(query, values={"username": username})
        if user is None:
            raise credentials_exception
        return UserInDB(**user)