namespace ChatApp.API.DTOs
{
    public class CreateConversationRequest
    {
        public string Name { get; set; }
        public bool IsGroup { get; set; } = false;
        public List<int> ParticipantIds { get; set; } = new List<int>();
    }

    public class ConversationDto
    {
        public int ConversationId { get; set; }
        public string Name { get; set; } // Nom fixe (pour les groupes)
        public string DisplayName { get; set; } // Nom calculé dynamiquement
        public bool IsGroup { get; set; }
        public DateTime CreatedAt { get; set; }
        public string LastMessage { get; set; }
        public DateTime? LastMessageTime { get; set; }
        public int UnreadCount { get; set; }

        // Ajout des propriétés manquantes
        public int? LastMessageSenderId { get; set; }
        public string LastMessageSenderName { get; set; }

        // Nouvelle propriété pour l'aperçu du dernier message
        public string LastMessagePreview { get; set; }

        public List<UserDto> Participants { get; set; } = new List<UserDto>();
    }

    public class MessageDto
    {
        public int MessageId { get; set; }
        public int ConversationId { get; set; }
        public int SenderId { get; set; }
        public string Content { get; set; }
        public DateTime SentAt { get; set; }
        public string SenderUsername { get; set; }
    }

    public class BlockUserRequest
    {
        public int BlockedUserId { get; set; }
    }

    public class ArchiveRequest
    {
        public int ConversationId { get; set; }
    }

    // Ajouter ces nouvelles classes pour les nouvelles requêtes
    public class MarkAsReadRequest
    {
        public int LastReadMessageId { get; set; }
    }

    public class LastReadResponse
    {
        public int LastReadMessageId { get; set; }
    }

    public class UpdateGroupNameRequest
    {
        public string NewName { get; set; } = string.Empty;
    }
}