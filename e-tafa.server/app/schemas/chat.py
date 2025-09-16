from pydantic import BaseModel
from datetime import datetime

class MessageCreate(BaseModel):
    content: str
    conversation_id: int
    sender_id: int
    original_language: str

class MessageResponse(BaseModel):
    message_id: int
    content: str
    translated_content: str
    sender_id: int
    sent_at: datetime

class ConversationResponse(BaseModel):
    conversation_id: int
    name: str
    is_group: bool
    last_message: MessageResponse = None
    unread_count: int = 0