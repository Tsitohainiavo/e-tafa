from sqlalchemy import Column, Integer, String, Boolean, TIMESTAMP
from sqlalchemy.sql import func
from app.config.database import Base

class User(Base):
    __tablename__ = "USERS"
    
    USER_ID = Column(Integer, primary_key=True, index=True)
    USERNAME = Column(String(50), unique=True, index=True)
    PASSWORD_HASH = Column(String(255))
    EMAIL = Column(String(100), unique=True, index=True)
    DEFAULT_LANGUAGE = Column(String(5), default='en')
    CREATED_AT = Column(TIMESTAMP, server_default=func.current_timestamp())
    # IS_ACTIVE = Column(Boolean, default=True)