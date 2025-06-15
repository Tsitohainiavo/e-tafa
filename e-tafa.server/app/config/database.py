import oracledb
import os
from dotenv import load_dotenv

load_dotenv()

def get_db_connection():
    try:
        connection = oracledb.connect(
            user=os.getenv("ORACLE_USER"),
            password=os.getenv("ORACLE_PASSWORD"),
            dsn=os.getenv("ORACLE_DSN")
        )
        return connection
    except oracledb.Error as e:
        raise Exception(f"Database connection failed: {str(e)}")

def close_db_connection(connection):
    if connection:
        connection.close()