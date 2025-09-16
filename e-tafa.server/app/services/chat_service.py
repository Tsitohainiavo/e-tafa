from sqlalchemy.orm import Session
from app.models import conversation, participant, message
from app.schemas.chat import MessageCreate

def create_message(db: Session, message: MessageCreate, target_language: str):
    # Save original message
    db_message = Message(
        CONVERSATION_ID=message.conversation_id,
        SENDER_ID=message.sender_id,
        CONTENT=message.content,
        ORIGINAL_LANGUAGE=message.original_language
    )
    db.add(db_message)
    db.commit()
    db.refresh(db_message)
    
    # Translate for recipient
    translated_content = translate_text(
        message.content,
        target_language,
        message.original_language
    )
    
    return {
        "message_id": db_message.MESSAGE_ID,
        "content": message.content,
        "translated_content": translated_content,
        "sender_id": message.sender_id,
        "sent_at": db_message.SENT_AT
    }

def get_user_conversations(db: Session, user_id: int):
    # Get conversations where user is participant
    participants = db.query(Participant).filter(Participant.USER_ID == user_id).all()
    conversation_ids = [p.CONVERSATION_ID for p in participants]
    
    conversations = []
    for conv_id in conversation_ids:
        conv = db.query(Conversation).get(conv_id)
        last_msg = db.query(Message).filter(
            Message.CONVERSATION_ID == conv_id
        ).order_by(Message.SENT_AT.desc()).first()
        
        unread = db.query(Message).filter(
            Message.CONVERSATION_ID == conv_id,
            Message.SENDER_ID != user_id,
            Message.READ_AT == None
        ).count()
        
        conversations.append({
            "conversation_id": conv.CONVERSATION_ID,
            "name": conv.NAME,
            "is_group": conv.IS_GROUP,
            "last_message": last_msg,
            "unread_count": unread
        })
    
    return conversations