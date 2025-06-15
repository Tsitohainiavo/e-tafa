from fastapi import APIRouter, Depends, WebSocket
from app.controllers.conversation_controller import ConversationController
from app.controllers.auth_controller import AuthController
from app.models.conversation import ConversationCreate, BlockUser, ArchiveConversation
from typing import List

router = APIRouter(prefix="/conversations", tags=["conversations"])
controller = ConversationController()

router.include_router(controller.router)

@router.websocket("/{conversation_id}")
async def websocket_endpoint(websocket: WebSocket, conversation_id: int, db=Depends(get_db)):
    await controller.websocket_endpoint(websocket, conversation_id, db)