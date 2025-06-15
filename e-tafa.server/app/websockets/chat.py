from fastapi import WebSocket, WebSocketDisconnect
from app.services.conversation_service import ConversationService
from app.utils.jwt import TokenData
import json
import logging

logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

class ConnectionManager:
    def __init__(self):
        self.active_connections: dict[int, list[WebSocket]] = {}

    async def connect(self, websocket: WebSocket, user_id: int):
        await websocket.accept()
        if user_id not in self.active_connections:
            self.active_connections[user_id] = []
        self.active_connections[user_id].append(websocket)
        logger.debug(f"User {user_id} connected to WebSocket")

    def disconnect(self, websocket: WebSocket, user_id: int):
        if user_id in self.active_connections:
            self.active_connections[user_id].remove(websocket)
            if not self.active_connections[user_id]:
                del self.active_connections[user_id]
        logger.debug(f"User {user_id} disconnected from WebSocket")

    async def broadcast(self, message: dict, conversation_id: int, conversation_service: ConversationService):
        # Get participants of the conversation
        connection = None
        try:
            connection = conversation_service.get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                SELECT user_id FROM conversation_participants
                WHERE conversation_id = :conversation_id
                """,
                {"conversation_id": conversation_id}
            )

            participant_ids = [row[0] for row in cursor.fetchall()]

            # Broadcast to all connected participants
            for user_id in participant_ids:
                if user_id in self.active_connections:
                    for connection in self.active_connections[user_id]:
                        await connection.send_json(message)

        except Exception as e:
            logger.error(f"Error broadcasting message: {str(e)}")
        finally:
            if connection:
                cursor.close()
                conversation_service.close_db_connection(connection)

manager = ConnectionManager()

async def websocket_endpoint(websocket: WebSocket, conversation_id: int, token_data: TokenData):
    await manager.connect(websocket, token_data.user_id)
    try:
        while True:
            data = await websocket.receive_json()
            message_content = data.get("content")
            if message_content:
                conversation_service = ConversationService()
                message = await conversation_service.send_message(
                    conversation_id=conversation_id,
                    message=MessageCreate(content=message_content),
                    current_user=token_data
                )
                broadcast_message = {
                    "message_id": message.message_id,
                    "conversation_id": message.conversation_id,
                    "sender_id": message.sender_id,
                    "content": message.content,
                    "sent_at": message.sent_at
                }
                await manager.broadcast(broadcast_message, conversation_id, conversation_service)
    except WebSocketDisconnect:
        manager.disconnect(websocket, token_data.user_id)
    except Exception as e:
        logger.error(f"WebSocket error: {str(e)}")
        manager.disconnect(websocket, token_data.user_id)