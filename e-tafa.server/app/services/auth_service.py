from sqlalchemy.orm import Session
from app.models.user import User
from app.utils.security import verify_password, get_password_hash

def authenticate_user(db: Session, email: str, password: str):
    user = db.query(User).filter(User.EMAIL == email).first()
    if not user or not verify_password(password, user.PASSWORD_HASH):
        return None
    return user

def create_user(db: Session, user_data):
    hashed_password = get_password_hash(user_data.password)
    db_user = User(
        USERNAME=user_data.username,
        EMAIL=user_data.email,
        PASSWORD_HASH=hashed_password,
        DEFAULT_LANGUAGE=user_data.default_language
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user