from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.dependencies.auth import get_current_user
from app.schemas.user import UserCreate, UserLogin, UserResponse
from app.schemas.token import TokenWithUser  # Modifié
from app.services.auth_service import authenticate_user, create_user
from app.utils.security import create_access_token, get_password_hash
from app.config.database import get_db
from app.models.user import User 

router = APIRouter()

@router.post("/register", response_model=UserResponse)
def register(user: UserCreate, db: Session = Depends(get_db)):
    db_user = db.query(User).filter(User.EMAIL == user.email).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    new_user = create_user(db, user)
    return {
        "user_id": new_user.USER_ID,
        "username": new_user.USERNAME,
        "email": new_user.EMAIL,
        "default_language": new_user.DEFAULT_LANGUAGE
    }

@router.post("/login", response_model=TokenWithUser)  # Modifié
def login(user: UserLogin, db: Session = Depends(get_db)):
    user_db = authenticate_user(db, user.email, user.password)
    if not user_db:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token = create_access_token(
        data={"sub": str(user_db.USER_ID)}
    )
    
    return {
        "access_token": access_token, 
        "token_type": "bearer", 
        "user": {  # Structure correcte pour UserResponse
            "user_id": user_db.USER_ID,
            "username": user_db.USERNAME,
            "email": user_db.EMAIL,
            "default_language": user_db.DEFAULT_LANGUAGE
        }
    }

@router.get("/me", response_model=UserResponse)
def get_current_user_data(current_user: dict = Depends(get_current_user), db: Session = Depends(get_db)):
    user = db.query(User).get(int(current_user["sub"]))
    return {
        "user_id": user.USER_ID,
        "username": user.USERNAME,
        "email": user.EMAIL,
        "default_language": user.DEFAULT_LANGUAGE
    }