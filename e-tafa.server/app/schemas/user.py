from pydantic import BaseModel, EmailStr
from pydantic.types import constr
from typing import Optional

class UserCreate(BaseModel):
    username: constr(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9]+$")
    email: EmailStr
    password: constr(min_length=8)

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    user_id: int
    username: str
    email: EmailStr
    default_language: str
    created_at: str

    class Config:
        from_attributes = True  