from fastapi import APIRouter, Depends, WebSocket, status
from app.websockets.manager import manager
from app.services.chat_service import create_message
from app.dependencies.auth import get_current_user
from app.schemas.chat import MessageCreate
from app.config.database import get_db
from typing import List
from app.schemas.conversation import ConversationResponse
from sqlalchemy.orm import Session
import json

router = APIRouter()

@router.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int, db=Depends(get_db)):
    await manager.connect(websocket, user_id)
    try:
        while True:
            data = await websocket.receive_text()
            message_data = json.loads(data)
            
            # Create and save message
            msg = MessageCreate(
                content=message_data["content"],
                conversation_id=message_data["conversation_id"],
                sender_id=user_id,
                original_language=message_data["original_language"]
            )
            
            # Get all participants in conversation
            participants = db.query(Participant).filter(
                Participant.CONVERSATION_ID == msg.conversation_id
            ).all()
            
            # Send message to each participant in their language
            for participant in participants:
                if participant.USER_ID == user_id:
                    continue  # Skip sender
                
                # Get user's preferred language
                user = db.query(User).get(participant.USER_ID)
                target_language = user.DEFAULT_LANGUAGE
                
                # Create translated message
                result = create_message(db, msg, target_language)
                
                # Send via WebSocket
                await manager.send_personal_message({
                    "type": "message",
                    "data": result
                }, participant.USER_ID)
    
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        manager.disconnect(websocket, user_id)

@router.get("/conversations", response_model=List[ConversationResponse])
# @router.get("/conversations")
def get_conversations(
    current_user: dict = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return chat_service.get_user_conversations(db, current_user["sub"])