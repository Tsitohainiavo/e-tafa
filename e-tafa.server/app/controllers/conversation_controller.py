from fastapi import APIRouter, Depends, HTTPException, status, WebSocket
from app.config.database import get_db
from app.models.conversation import ConversationCreate, MessageCreate, Message
from app.controllers.auth_controller import AuthController
from typing import List
import json

class ConversationController:
    def __init__(self):
        self.router = APIRouter()
        self.router.get("/conversations")(self.get_conversations)
        self.router.get("/conversations/users")(self.get_users)
        self.router.get("/conversations/{conversation_id}/messages")(self.get_messages)
        self.router.get("/conversations/{conversation_id}/participants")(self.get_participants)
        self.router.get("/conversations/blocked")(self.get_blocked_users)
        self.router.get("/conversations/archived")(self.get_archived_conversations)
        self.router.post("/conversations")(self.create_conversation)
        self.router.post("/conversations/block")(self.block_user)
        self.router.post("/conversations/archive")(self.archive_conversation)
        self.router.delete("/conversations/{conversation_id}")(self.delete_conversation)
        self.router.delete("/conversations/block/{blocked_user_id}")(self.unblock_user)
        self.router.delete("/conversations/archive/{conversation_id}")(self.unarchive_conversation)

    async def get_conversations(self, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            SELECT c.conversation_id, c.name, c.is_group, c.created_at, m.content as last_message, m.sent_at as last_message_time,
                   (SELECT COUNT(*) FROM messages m2 WHERE m2.conversation_id = c.conversation_id AND m2.sent_at > COALESCE(
                       (SELECT joined_at FROM conversation_participants cp WHERE cp.conversation_id = c.conversation_id AND cp.user_id = :user_id), SYSTIMESTAMP)) as unread_count
            FROM conversations c
            JOIN conversation_participants cp ON c.conversation_id = cp.conversation_id
            LEFT JOIN messages m ON c.conversation_id = m.conversation_id
            WHERE cp.user_id = :user_id
            AND c.conversation_id NOT IN (SELECT conversation_id FROM archived_conversations WHERE user_id = :user_id)
            AND (m.sent_at IS NULL OR m.sent_at = (SELECT MAX(sent_at) FROM messages m2 WHERE m2.conversation_id = c.conversation_id))
            ORDER BY COALESCE(m.sent_at, c.created_at) DESC
        """
        conversations = await db.fetch_all(query, values={"user_id": current_user.user_id})
        return [
            {
                "conversation_id": conv["conversation_id"],
                "name": conv["name"] or await self.get_conversation_name(conv["conversation_id"], current_user.user_id, db),
                "is_group": bool(conv["is_group"]),
                "created_at": conv["created_at"],
                "last_message": conv["last_message"],
                "last_message_time": conv["last_message_time"],
                "unread_count": conv["unread_count"]
            }
            for conv in conversations
        ]

    async def get_conversation_name(self, conversation_id: int, user_id: int, db):
        query = """
            SELECT u.username
            FROM conversation_participants cp
            JOIN users u ON cp.user_id = u.user_id
            WHERE cp.conversation_id = :conversation_id AND cp.user_id != :user_id
        """
        participants = await db.fetch_all(query, values={"conversation_id": conversation_id, "user_id": user_id})
        return ", ".join(participant["username"] for participant in participants) if participants else "Conversation"

    async def get_users(self, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = "SELECT user_id, username, email FROM users WHERE user_id != :user_id"
        users = await db.fetch_all(query, values={"user_id": current_user.user_id})
        return [
            {
                "user_id": user["user_id"],
                "username": user["username"],
                "email": user["email"]
            }
            for user in users
        ]

    async def get_messages(self, conversation_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            SELECT m.message_id, m.conversation_id, m.sender_id, m.content, m.sent_at
            FROM messages m
            JOIN conversation_participants cp ON m.conversation_id = cp.conversation_id
            WHERE m.conversation_id = :conversation_id AND cp.user_id = :user_id
            ORDER BY m.sent_at ASC
        """
        messages = await db.fetch_all(query, values={"conversation_id": conversation_id, "user_id": current_user.user_id})
        if not messages:
            raise HTTPException(status_code=404, detail="Conversation non trouvée ou accès non autorisé")
        return [
            {
                "message_id": msg["message_id"],
                "conversation_id": msg["conversation_id"],
                "sender_id": msg["sender_id"],
                "content": msg["content"],
                "sent_at": msg["sent_at"]
            }
            for msg in messages
        ]

    async def get_participants(self, conversation_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            SELECT u.user_id
            FROM conversation_participants cp
            JOIN users u ON cp.user_id = u.user_id
            WHERE cp.conversation_id = :conversation_id
        """
        participants = await db.fetch_all(query, values={"conversation_id": conversation_id})
        if not participants:
            raise HTTPException(status_code=404, detail="Conversation non trouvée")
        return [participant["user_id"] for participant in participants]

    async def get_blocked_users(self, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            SELECT u.user_id, u.username
            FROM blocked_users bu
            JOIN users u ON bu.blocked_user_id = u.user_id
            WHERE bu.user_id = :user_id
        """
        blocked_users = await db.fetch_all(query, values={"user_id": current_user.user_id})
        return [
            {
                "user_id": user["user_id"],
                "username": user["username"]
            }
            for user in blocked_users
        ]

    async def get_archived_conversations(self, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            SELECT c.conversation_id, c.name, c.is_group, c.created_at, m.content as last_message, m.sent_at as last_message_time
            FROM conversations c
            JOIN archived_conversations ac ON c.conversation_id = ac.conversation_id
            LEFT JOIN messages m ON c.conversation_id = m.conversation_id
            WHERE ac.user_id = :user_id
            AND (m.sent_at IS NULL OR m.sent_at = (SELECT MAX(sent_at) FROM messages m2 WHERE m2.conversation_id = c.conversation_id))
            ORDER BY COALESCE(m.sent_at, c.created_at) DESC
        """
        conversations = await db.fetch_all(query, values={"user_id": current_user.user_id})
        return [
            {
                "conversation_id": conv["conversation_id"],
                "name": conv["name"] or await self.get_conversation_name(conv["conversation_id"], current_user.user_id, db),
                "is_group": bool(conv["is_group"]),
                "created_at": conv["created_at"],
                "last_message": conv["last_message"],
                "last_message_time": conv["last_message_time"]
            }
            for conv in conversations
        ]

    async def create_conversation(self, conv: ConversationCreate, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        async with db.transaction():
            query = """
                INSERT INTO conversations (name, is_group)
                VALUES (:name, :is_group)
                RETURNING conversation_id, name, is_group, created_at
            """
            values = {"name": conv.name, "is_group": conv.is_group}
            conversation = await db.fetch_one(query, values=values)

            participant_ids = [current_user.user_id] + conv.participant_ids
            for user_id in set(participant_ids):
                query = """
                    INSERT INTO conversation_participants (conversation_id, user_id)
                    VALUES (:conversation_id, :user_id)
                """
                await db.execute(query, values={"conversation_id": conversation["conversation_id"], "user_id": user_id})

            return {
                "conversation_id": conversation["conversation_id"],
                "name": conversation["name"] or await self.get_conversation_name(conversation["conversation_id"], current_user.user_id, db),
                "is_group": bool(conversation["is_group"]),
                "created_at": conversation["created_at"]
            }

    async def block_user(self, blocked_user_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            INSERT INTO blocked_users (user_id, blocked_user_id)
            VALUES (:user_id, :blocked_user_id)
        """
        try:
            await db.execute(query, values={"user_id": current_user.user_id, "blocked_user_id": blocked_user_id})
        except Exception as e:
            raise HTTPException(status_code=400, detail="Impossible de bloquer l'utilisateur")
        return {"message": "Utilisateur bloqué"}

    async def unblock_user(self, blocked_user_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            DELETE FROM blocked_users
            WHERE user_id = :user_id AND blocked_user_id = :blocked_user_id
        """
        result = await db.execute(query, values={"user_id": current_user.user_id, "blocked_user_id": blocked_user_id})
        if result == 0:
            raise HTTPException(status_code=404, detail="Utilisateur non bloqué")
        return {"message": "Utilisateur débloqué"}

    async def archive_conversation(self, conversation_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            INSERT INTO archived_conversations (user_id, conversation_id)
            VALUES (:user_id, :conversation_id)
        """
        try:
            await db.execute(query, values={"user_id": current_user.user_id, "conversation_id": conversation_id})
        except Exception as e:
            raise HTTPException(status_code=400, detail="Impossible d'archiver la conversation")
        return {"message": "Conversation archivée"}

    async def unarchive_conversation(self, conversation_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            DELETE FROM archived_conversations
            WHERE user_id = :user_id AND conversation_id = :conversation_id
        """
        result = await db.execute(query, values={"user_id": current_user.user_id, "conversation_id": conversation_id})
        if result == 0:
            raise HTTPException(status_code=404, detail="Conversation non archivée")
        return {"message": "Conversation désarchivée"}

    async def delete_conversation(self, conversation_id: int, db=Depends(get_db), current_user=Depends(AuthController().get_current_user)):
        query = """
            DELETE FROM conversation_participants
            WHERE conversation_id = :conversation_id AND user_id = :user_id
        """
        result = await db.execute(query, values={"conversation_id": conversation_id, "user_id": current_user.user_id})
        if result == 0:
            raise HTTPException(status_code=404, detail="Conversation non trouvée ou accès non autorisé")
        return {"message": "Conversation supprimée"}

    async def websocket_endpoint(self, websocket: WebSocket, conversation_id: int, db=Depends(get_db)):
        await websocket.accept()
        try:
            while True:
                data = await websocket.receive_text()
                message_data = json.loads(data)
                query = """
                    INSERT INTO messages (conversation_id, sender_id, content)
                    VALUES (:conversation_id, :sender_id, :content)
                    RETURNING message_id, conversation_id, sender_id, content, sent_at
                """
                values = {
                    "conversation_id": conversation_id,
                    "sender_id": 1,  # À remplacer par l'ID de l'utilisateur authentifié
                    "content": message_data["content"]
                }
                message = await db.fetch_one(query, values=values)
                await websocket.send_json({
                    "message_id": message["message_id"],
                    "conversation_id": message["conversation_id"],
                    "sender_id": message["sender_id"],
                    "content": message["content"],
                    "sent_at": message["sent_at"].isoformat()
                })
        except Exception as e:
            await websocket.close()