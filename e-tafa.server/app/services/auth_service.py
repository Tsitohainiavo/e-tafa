import oracledb
from fastapi import HTTPException, status
from passlib.context import CryptContext
from app.config.database import get_db_connection, close_db_connection
from app.models.user import User
from app.schemas.user import UserCreate, UserLogin, UserResponse
from app.utils.jwt import create_access_token
from datetime import timedelta
import logging

# Configure logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

class AuthService:
    @staticmethod
    def hash_password(password: str) -> str:
        return pwd_context.hash(password)

    @staticmethod
    def verify_password(plain_password: str, hashed_password: str) -> bool:
        return pwd_context.verify(plain_password, hashed_password)

    @staticmethod
    async def register_user(user: UserCreate) -> UserResponse:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            # Log input data
            logger.debug(f"Registering user: username={user.username}, email={user.email}")

            # Check if username or email exists
            cursor.execute(
                "SELECT username, email FROM users WHERE username = :username OR email = :email",
                {"username": user.username, "email": user.email}
            )
            existing_user = cursor.fetchone()
            if existing_user:
                field = "username" if existing_user[0] == user.username else "email"
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"{field} already exists"
                )

            # Hash password
            password_hash = AuthService.hash_password(user.password)

            # Define output variables for RETURNING clause with explicit sizes
            user_id = cursor.var(int)
            username_out = cursor.var(str, size=50)
            email_out = cursor.var(str, size=100)
            default_language_out = cursor.var(str, size=5)
            created_at_out = cursor.var(oracledb.DB_TYPE_TIMESTAMP)

            # Insert user with explicit bind variables
            cursor.execute(
                """
                INSERT INTO users (username, password_hash, email, default_language)
                VALUES (:username, :password_hash, :email, :default_language)
                RETURNING user_id, username, email, default_language, created_at
                INTO :user_id, :username_out, :email_out, :default_language_out, :created_at_out
                """,
                {
                    "username": user.username,
                    "password_hash": password_hash,
                    "email": user.email,
                    "default_language": "en",
                    "user_id": user_id,
                    "username_out": username_out,
                    "email_out": email_out,
                    "default_language_out": default_language_out,
                    "created_at_out": created_at_out
                }
            )

            connection.commit()

            # Log returned values
            logger.debug(
                f"User registered: user_id={user_id.getvalue()[0]}, "
                f"username={username_out.getvalue()[0]}, "
                f"email={email_out.getvalue()[0]}, "
                f"default_language={default_language_out.getvalue()[0]}"
            )

            return UserResponse(
                user_id=user_id.getvalue()[0],
                username=username_out.getvalue()[0],
                email=email_out.getvalue()[0],
                default_language=default_language_out.getvalue()[0],
                created_at=created_at_out.getvalue()[0].isoformat()
            )

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Database error: {str(e)}"
            )
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def login_user(user: UserLogin) -> dict:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            # Log input data
            logger.debug(f"Logging in user: email={user.email}")

            # Fetch user
            cursor.execute(
                "SELECT user_id, username, email, password_hash, default_language, created_at FROM users WHERE email = :email",
                {"email": user.email}
            )
            db_user = cursor.fetchone()

            if not db_user or not AuthService.verify_password(user.password, db_user[3]):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid email or password"
                )

            # Generate JWT token
            access_token_expires = timedelta(minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES")))
            access_token = create_access_token(
                data={"user_id": db_user[0], "sub": db_user[1]},
                expires_delta=access_token_expires
            )

            # Log successful login
            logger.debug(f"User logged in: user_id={db_user[0]}, username={db_user[1]}")

            return {
                "access_token": access_token,
                "token_type": "bearer",
                "user": UserResponse(
                    user_id=db_user[0],
                    username=db_user[1],
                    email=db_user[2],
                    default_language=db_user[4],
                    created_at=db_user[5].isoformat()
                )
            }

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Database error: {str(e)}"
            )
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)