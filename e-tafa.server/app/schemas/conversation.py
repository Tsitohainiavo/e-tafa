from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime

class MessageCreate(BaseModel):
    content: str

class MessageResponse(BaseModel):
    message_id: int
    conversation_id: int
    sender_id: int
    content: str
    sent_at: str

class ConversationCreate(BaseModel):
    name: Optional[str] = None
    is_group: bool = False
    participant_ids: Optional[List[int]] = None

class ConversationResponse(BaseModel):
    conversation_id: int
    name: str
    is_group: bool
    last_message: Optional[str]
    last_message_time: Optional[str]
    unread_count: int
    created_at: str

class BlockedUserCreate(BaseModel):
    blocked_user_id: int

class BlockedUserResponse(BaseModel):
    block_id: int
    blocked_user_id: int
    blocked_at: str

class ArchivedConversationCreate(BaseModel):
    conversation_id: int

class ArchivedConversationResponse(BaseModel):
    archive_id: int
    conversation_id: int
    archived_at: str