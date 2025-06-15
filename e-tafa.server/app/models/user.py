from typing import Optional
from datetime import datetime

class User:
    def __init__(
        self,
        user_id: int,
        username: str,
        email: str,
        password_hash: str,
        default_language: str = "en",
        created_at: Optional[datetime] = None
    ):
        self.user_id = user_id
        self.username = username
        self.email = email
        self.password_hash = password_hash
        self.default_language = default_language
        self.created_at = created_at