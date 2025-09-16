import os
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# ORACLE_USER = os.getenv("c##chat_app")
# ORACLE_PASSWORD = os.getenv("1234")
# ORACLE_HOST = os.getenv("localhost")
# ORACLE_PORT = os.getenv(1521)
# ORACLE_DB = os.getenv("FREE")

# DATABASE_URL = f"oracle+cx_oracle://{ORACLE_USER}:{ORACLE_PASSWORD}@{ORACLE_HOST}:{ORACLE_PORT}/?service_name={ORACLE_DB}"
DATABASE_URL = f"oracle+oracledb://c##chat_app:1234@localhost:1521/?service_name=FREE"

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()