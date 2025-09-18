from sqlalchemy import Column, Integer, String, Boolean, TIMESTAMP, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.config.database import Base

class Conversation(Base):
    __tablename__ = "CONVERSATIONS"
    
    CONVERSATION_ID = Column(Integer, primary_key=True, index=True)
    NAME = Column(String(100))
    IS_GROUP = Column(Boolean, default=False)
    CREATED_AT = Column(TIMESTAMP, server_default=func.current_timestamp())
    
    participants = relationship("Participant", back_populates="conversation")
    messages = relationship("Message", back_populates="conversation")

# class Participant(Base):
#     __tablename__ = "CONVERSATION_PARTICIPANTS"
    
#     PARTICIPANT_ID = Column(Integer, primary_key=True, index=True)
#     CONVERSATION_ID = Column(Integer, ForeignKey("CONVERSATIONS.CONVERSATION_ID"))
#     USER_ID = Column(Integer, ForeignKey("USERS.USER_ID"))
#     JOINED_AT = Column(TIMESTAMP, server_default=func.current_timestamp())
    
#     conversation = relationship("Conversation", back_populates="participants")
#     user = relationship("User")