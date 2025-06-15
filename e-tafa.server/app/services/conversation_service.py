import oracledb
from fastapi import HTTPException, status
from app.config.database import get_db_connection, close_db_connection
from app.schemas.conversation import (
    ConversationCreate, ConversationResponse,
    MessageCreate, MessageResponse,
    BlockedUserCreate, BlockedUserResponse,
    ArchivedConversationCreate, ArchivedConversationResponse
)
from app.utils.jwt import TokenData
import logging
from datetime import datetime

logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

class ConversationService:
    @staticmethod
    async def get_conversations(current_user: TokenData) -> list[ConversationResponse]:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                SELECT 
                    c.conversation_id,
                    c.name,
                    c.is_group,
                    m.content AS last_message,
                    TO_CHAR(m.sent_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS last_message_time,
                    COUNT(CASE WHEN m.sent_at > cp.joined_at THEN 1 END) AS unread_count,
                    TO_CHAR(c.created_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at
                FROM conversations c
                JOIN conversation_participants cp ON c.conversation_id = cp.conversation_id
                LEFT JOIN messages m ON c.conversation_id = m.conversation_id
                WHERE cp.user_id = :user_id
                GROUP BY c.conversation_id, c.name, c.is_group, m.content, m.sent_at, c.created_at
                ORDER BY COALESCE(m.sent_at, c.created_at) DESC
                """,
                {"user_id": current_user.user_id}
            )

            conversations = []
            for row in cursor.fetchall():
                conversations.append(ConversationResponse(
                    conversation_id=row[0],
                    name=row[1] or f"Chat with {current_user.username}",
                    is_group=row[2] == 1,
                    last_message=row[3],
                    last_message_time=row[4],
                    unread_count=row[5],
                    created_at=row[6]
                ))

            return conversations

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def create_conversation(conversation: ConversationCreate, current_user: TokenData) -> ConversationResponse:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            # Create conversation
            cursor.execute(
                """
                INSERT INTO conversations (name, is_group)
                VALUES (:name, :is_group)
                RETURNING conversation_id, name, is_group, created_at
                INTO :conversation_id, :name_out, :is_group_out, :created_at_out
                """,
                {
                    "name": conversation.name,
                    "is_group": 1 if conversation.is_group else 0,
                    "conversation_id": cursor.var(int),
                    "name_out": cursor.var(str, size=100),
                    "is_group_out": cursor.var(int),
                    "created_at_out": cursor.var(oracledb.DB_TYPE_TIMESTAMP)
                }
            )

            conversation_id, name, is_group, created_at = cursor.fetchone()

            # Add current user as participant
            cursor.execute(
                """
                INSERT INTO conversation_participants (conversation_id, user_id)
                VALUES (:conversation_id, :user_id)
                """,
                {"conversation_id": conversation_id, "user_id": current_user.user_id}
            )

            # Add other participants if group
            if conversation.is_group and conversation.participant_ids:
                for user_id in conversation.participant_ids:
                    cursor.execute(
                        """
                        INSERT INTO conversation_participants (conversation_id, user_id)
                        VALUES (:conversation_id, :user_id)
                        """,
                        {"conversation_id": conversation_id, "user_id": user_id}
                    )

            connection.commit()

            return ConversationResponse(
                conversation_id=conversation_id,
                name=name or f"Chat with {current_user.username}",
                is_group=is_group == 1,
                last_message=None,
                last_message_time=None,
                unread_count=0,
                created_at=created_at.isoformat()
            )

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def get_messages(conversation_id: int, current_user: TokenData) -> list[MessageResponse]:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            # Verify user is participant
            cursor.execute(
                """
                SELECT 1 FROM conversation_participants
                WHERE conversation_id = :conversation_id AND user_id = :user_id
                """,
                {"conversation_id": conversation_id, "user_id": current_user.user_id}
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a participant")

            cursor.execute(
                """
                SELECT message_id, conversation_id, sender_id, content, TO_CHAR(sent_at, 'YYYY-MM-DD"T"HH24:MI:SS')
                FROM messages
                WHERE conversation_id = :conversation_id
                ORDER BY sent_at ASC
                """,
                {"conversation_id": conversation_id}
            )

            messages = []
            for row in cursor.fetchall():
                messages.append(MessageResponse(
                    message_id=row[0],
                    conversation_id=row[1],
                    sender_id=row[2],
                    content=row[3],
                    sent_at=row[4]
                ))

            return messages

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def send_message(conversation_id: int, message: MessageCreate, current_user: TokenData) -> MessageResponse:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            # Verify user is participant
            cursor.execute(
                """
                SELECT 1 FROM conversation_participants
                WHERE conversation_id = :conversation_id AND user_id = :user_id
                """,
                {"conversation_id": conversation_id, "user_id": current_user.user_id}
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a participant")

            # Insert message
            cursor.execute(
                """
                INSERT INTO messages (conversation_id, sender_id, content)
                VALUES (:conversation_id, :sender_id, :content)
                RETURNING message_id, conversation_id, sender_id, content, TO_CHAR(sent_at, 'YYYY-MM-DD"T"HH24:MI:SS')
                INTO :message_id, :conversation_id_out, :sender_id_out, :content_out, :sent_at_out
                """,
                {
                    "conversation_id": conversation_id,
                    "sender_id": current_user.user_id,
                    "content": message.content,
                    "message_id": cursor.var(int),
                    "conversation_id_out": cursor.var(int),
                    "sender_id_out": cursor.var(int),
                    "content_out": cursor.var(str, size=2000),
                    "sent_at_out": cursor.var(str, size=50)
                }
            )

            message_id, conversation_id, sender_id, content, sent_at = cursor.fetchone()

            connection.commit()

            return MessageResponse(
                message_id=message_id,
                conversation_id=conversation_id,
                sender_id=sender_id,
                content=content,
                sent_at=sent_at
            )

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def get_users(current_user: TokenData) -> list[dict]:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                SELECT user_id, username, email
                FROM users
                WHERE user_id != :user_id
                AND user_id NOT IN (
                    SELECT blocked_user_id FROM blocked_users WHERE user_id = :user_id
                )
                """,
                {"user_id": current_user.user_id}
            )

            users = [{"user_id": row[0], "username": row[1], "email": row[2]} for row in cursor.fetchall()]
            return users

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def block_user(block: BlockedUserCreate, current_user: TokenData) -> BlockedUserResponse:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                INSERT INTO blocked_users (user_id, blocked_user_id)
                VALUES (:user_id, :blocked_user_id)
                RETURNING block_id, blocked_user_id, TO_CHAR(blocked_at, 'YYYY-MM-DD"T"HH24:MI:SS')
                INTO :block_id, :blocked_user_id_out, :blocked_at_out
                """,
                {
                    "user_id": current_user.user_id,
                    "blocked_user_id": block.blocked_user_id,
                    "block_id": cursor.var(int),
                    "blocked_user_id_out": cursor.var(int),
                    "blocked_at_out": cursor.var(str, size=50)
                }
            )

            block_id, blocked_user_id, blocked_at = cursor.fetchone()

            connection.commit()

            return BlockedUserResponse(
                block_id=block_id,
                blocked_user_id=blocked_user_id,
                blocked_at=blocked_at
            )

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def unblock_user(blocked_user_id: int, current_user: TokenData):
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                DELETE FROM blocked_users
                WHERE user_id = :user_id AND blocked_user_id = :blocked_user_id
                """,
                {"user_id": current_user.user_id, "blocked_user_id": blocked_user_id}
            )

            if cursor.rowcount == 0:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not blocked")

            connection.commit()

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def archive_conversation(archive: ArchivedConversationCreate, current_user: TokenData) -> ArchivedConversationResponse:
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                INSERT INTO archived_conversations (user_id, conversation_id)
                VALUES (:user_id, :conversation_id)
                RETURNING archive_id, conversation_id, TO_CHAR(archived_at, 'YYYY-MM-DD"T"HH24:MI:SS')
                INTO :archive_id, :conversation_id_out, :archived_at_out
                """,
                {
                    "user_id": current_user.user_id,
                    "conversation_id": archive.conversation_id,
                    "archive_id": cursor.var(int),
                    "conversation_id_out": cursor.var(int),
                    "archived_at_out": cursor.var(str, size=50)
                }
            )

            archive_id, conversation_id, archived_at = cursor.fetchone()

            connection.commit()

            return ArchivedConversationResponse(
                archive_id=archive_id,
                conversation_id=conversation_id,
                archived_at=archived_at
            )

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def unarchive_conversation(conversation_id: int, current_user: TokenData):
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            cursor.execute(
                """
                DELETE FROM archived_conversations
                WHERE user_id = :user_id AND conversation_id = :conversation_id
                """,
                {"user_id": current_user.user_id, "conversation_id": conversation_id}
            )

            if cursor.rowcount == 0:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not archived")

            connection.commit()

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)

    @staticmethod
    async def delete_conversation(conversation_id: int, current_user: TokenData):
        connection = None
        try:
            connection = get_db_connection()
            cursor = connection.cursor()

            # Verify user is participant
            cursor.execute(
                """
                SELECT 1 FROM conversation_participants
                WHERE conversation_id = :conversation_id AND user_id = :user_id
                """,
                {"conversation_id": conversation_id, "user_id": current_user.user_id}
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a participant")

            # Remove user from conversation
            cursor.execute(
                """
                DELETE FROM conversation_participants
                WHERE conversation_id = :conversation_id AND user_id = :user_id
                """,
                {"conversation_id": conversation_id, "user_id": current_user.user_id}
            )

            # If no participants remain, delete conversation and messages
            cursor.execute(
                """
                SELECT COUNT(*) FROM conversation_participants WHERE conversation_id = :conversation_id
                """,
                {"conversation_id": conversation_id}
            )
            participant_count = cursor.fetchone()[0]

            if participant_count == 0:
                cursor.execute(
                    """
                    DELETE FROM messages WHERE conversation_id = :conversation_id
                    """,
                    {"conversation_id": conversation_id}
                )
                cursor.execute(
                    """
                    DELETE FROM conversations WHERE conversation_id = :conversation_id
                    """,
                    {"conversation_id": conversation_id}
                )

            connection.commit()

        except oracledb.Error as e:
            logger.error(f"Database error: {str(e)}")
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Database error: {str(e)}")
        finally:
            if connection:
                cursor.close()
                close_db_connection(connection)