from sqlalchemy import Column, Integer, String, TIMESTAMP, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.config.database import Base

class Message(Base):
    __tablename__ = "MESSAGES"
    
    MESSAGE_ID = Column(Integer, primary_key=True, index=True)
    CONVERSATION_ID = Column(Integer, ForeignKey("CONVERSATIONS.CONVERSATION_ID"))
    SENDER_ID = Column(Integer, ForeignKey("USERS.USER_ID"))
    CONTENT = Column(String(2000))
    ORIGINAL_LANGUAGE = Column(String(5))
    SENT_AT = Column(TIMESTAMP, server_default=func.current_timestamp())
    
    conversation = relationship("Conversation", back_populates="messages")
    sender = relationship("User")