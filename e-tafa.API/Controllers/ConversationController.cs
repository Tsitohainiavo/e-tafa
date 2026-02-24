using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ChatApp.API.Data;
using ChatApp.API.Models;
using ChatApp.API.DTOs;
using ChatApp.API.Services;

namespace ChatApp.API.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ConversationController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ITokenService _tokenService;

        public ConversationController(ApplicationDbContext context, ITokenService tokenService)
        {
            _context = context;
            _tokenService = tokenService;
        }

        private int? GetUserIdFromToken()
        {
            try
            {
                var authHeader = Request.Headers["Authorization"].ToString();
                if (string.IsNullOrEmpty(authHeader) || !authHeader.StartsWith("Bearer "))
                {
                    return null;
                }

                var token = authHeader.Substring("Bearer ".Length).Trim();
                return _tokenService.ValidateToken(token);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error validating token: {ex.Message}");
                return null;
            }
        }

        [HttpGet("conversations")]
        public async Task<ActionResult<List<ConversationDto>>> GetConversations()
        {
            try
            {
                var userId = GetUserIdFromToken();
                if (userId == null)
                {
                    return Unauthorized("Token invalide ou manquant");
                }

                Console.WriteLine($"🔍 Fetching conversations for user: {userId}");

                // Récupérer toutes les conversations où l'utilisateur est participant
                var conversationIds = await _context.ConversationParticipants
                    .Where(cp => cp.UserId == userId)
                    .Select(cp => cp.ConversationId)
                    .ToListAsync();

                Console.WriteLine($"📂 User is in {conversationIds.Count} conversations");

                if (conversationIds.Count == 0)
                {
                    return new List<ConversationDto>();
                }

                // Récupérer les conversations avec leurs derniers messages
                var conversations = await _context.Conversations
                    .Where(c => conversationIds.Contains(c.ConversationId) &&
                               !c.ArchivedConversations.Any(ac => ac.UserId == userId))
                    .Include(c => c.Participants)
                        .ThenInclude(p => p.User)
                    .Include(c => c.Messages.OrderByDescending(m => m.SentAt).Take(1))
                        .ThenInclude(m => m.Sender)
                    .ToListAsync();

                Console.WriteLine($"📊 Found {conversations.Count} conversation details");

                var result = new List<ConversationDto>();

                foreach (var conversation in conversations)
                {
                    var lastMessage = conversation.Messages.FirstOrDefault();

                    // Calculer l'aperçu du dernier message
                    string lastMessagePreview = "Aucun message";
                    int? lastMessageSenderId = null;
                    string lastMessageSenderName = null;

                    if (lastMessage != null)
                    {
                        lastMessageSenderId = lastMessage.SenderId;
                        lastMessageSenderName = lastMessage.Sender?.Username;

                        if (lastMessage.SenderId == userId)
                        {
                            lastMessagePreview = $"Vous: {lastMessage.Content}";
                        }
                        else if (conversation.IsGroup && !string.IsNullOrEmpty(lastMessageSenderName))
                        {
                            lastMessagePreview = $"{lastMessageSenderName}: {lastMessage.Content}";
                        }
                        else
                        {
                            lastMessagePreview = lastMessage.Content;
                        }
                    }

                    // DÉBUT : SIMPLIFIER LE CALCUL DES MESSAGES NON LUS
                    // Pour éviter l'erreur avec MessageReads qui n'existe pas encore
                    int unreadCount = 0;

                    // Si la table MessageReads existe, l'utiliser
                    try
                    {
                        unreadCount = await _context.Messages
                            .Where(m => m.ConversationId == conversation.ConversationId &&
                                       m.SenderId != userId &&
                                       !_context.MessageReads.Any(mr => mr.UserId == userId && mr.MessageId == m.MessageId))
                            .CountAsync();
                    }
                    catch
                    {
                        // Si la table n'existe pas encore, utiliser une valeur par défaut
                        // Ou un calcul simplifié basé sur la date
                        var lastWeek = DateTime.UtcNow.AddDays(-7);
                        unreadCount = await _context.Messages
                            .Where(m => m.ConversationId == conversation.ConversationId &&
                                       m.SenderId != userId &&
                                       m.SentAt > lastWeek)
                            .CountAsync();
                    }
                    // FIN : CALCUL SIMPLIFIÉ

                    // Déterminer le nom à afficher
                    string displayName;
                    if (conversation.IsGroup)
                    {
                        displayName = !string.IsNullOrEmpty(conversation.Name)
                            ? conversation.Name
                            : string.Join(", ", conversation.Participants
                                .Where(p => p.UserId != userId)
                                .Select(p => p.User.Username)
                                .Take(3)) + (conversation.Participants.Count > 4 ? "..." : "");
                    }
                    else
                    {
                        var otherUser = conversation.Participants
                            .FirstOrDefault(p => p.UserId != userId)?.User;
                        displayName = otherUser?.Username ?? "Utilisateur inconnu";
                    }

                    result.Add(new ConversationDto
                    {
                        ConversationId = conversation.ConversationId,
                        Name = conversation.Name,
                        DisplayName = displayName,
                        IsGroup = conversation.IsGroup,
                        CreatedAt = conversation.CreatedAt,
                        LastMessage = lastMessage?.Content ?? "",
                        LastMessageTime = lastMessage?.SentAt,
                        LastMessageSenderId = lastMessageSenderId,
                        LastMessageSenderName = lastMessageSenderName,
                        LastMessagePreview = lastMessagePreview,
                        UnreadCount = unreadCount,
                        Participants = conversation.Participants.Select(p => new UserDto
                        {
                            UserId = p.User.UserId,
                            Username = p.User.Username,
                            Email = p.User.Email,
                            DefaultLanguage = p.User.DefaultLanguage,
                            CreatedAt = p.User.CreatedAt
                        }).ToList()
                    });
                }

                // Trier par date du dernier message
                var sortedResult = result
                    .OrderByDescending(c => c.LastMessageTime ?? c.CreatedAt)
                    .ToList();

                Console.WriteLine($"✅ Returning {sortedResult.Count} conversations");
                return sortedResult;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error in GetConversations: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                return StatusCode(500, "Erreur serveur");
            }
        }
        [HttpPost("conversations/{conversationId}/markasread")]
        public async Task<ActionResult> MarkConversationAsRead(int conversationId, MarkAsReadRequest request)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            try
            {
                Console.WriteLine($"🔍 Marking conversation {conversationId} as read for user {userId}");

                // Vérifier la participation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ User {userId} is not a participant of conversation {conversationId}");
                    return Forbid();
                }

                // Pour marquer tous les messages comme lus, on récupère le dernier message
                var lastMessage = await _context.Messages
                    .Where(m => m.ConversationId == conversationId)
                    .OrderByDescending(m => m.SentAt)
                    .FirstOrDefaultAsync();

                if (lastMessage == null)
                {
                    return Ok(new { message = "Aucun message dans la conversation" });
                }

                // CORRECTION : Vérifier d'abord si l'enregistrement existe déjà
                var existingRead = await _context.MessageReads
                    .FirstOrDefaultAsync(mr => mr.UserId == userId && mr.MessageId == lastMessage.MessageId);

                if (existingRead == null)
                {
                    var messageRead = new MessageRead
                    {
                        UserId = userId.Value,
                        MessageId = lastMessage.MessageId,
                        ReadAt = DateTime.UtcNow
                    };

                    _context.MessageReads.Add(messageRead);
                    await _context.SaveChangesAsync();
                    Console.WriteLine($"✅ Created new MessageRead entry for user {userId}, message {lastMessage.MessageId}");
                }
                else
                {
                    // Mettre à jour la date de lecture si nécessaire
                    existingRead.ReadAt = DateTime.UtcNow;
                    _context.MessageReads.Update(existingRead);
                    await _context.SaveChangesAsync();
                    Console.WriteLine($"✅ Updated existing MessageRead entry for user {userId}, message {lastMessage.MessageId}");
                }

                Console.WriteLine($"✅ Conversation {conversationId} marked as read for user {userId}");
                return Ok(new { message = "Conversation marquée comme lue" });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error marking as read: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                return StatusCode(500, "Erreur lors du marquage comme lu");
            }
        }

        [HttpGet("conversations/{conversationId}/lastread")]
        public async Task<ActionResult<LastReadResponse>> GetLastReadMessage(int conversationId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            try
            {
                var lastRead = await _context.MessageReads
                    .Where(mr => mr.UserId == userId && mr.Message.ConversationId == conversationId)
                    .OrderByDescending(mr => mr.MessageId)
                    .Select(mr => mr.MessageId)
                    .FirstOrDefaultAsync();

                return Ok(new LastReadResponse { LastReadMessageId = lastRead });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error getting last read: {ex.Message}");
                return StatusCode(500, "Erreur serveur");
            }
        }

        [HttpPost("conversations")]
        public async Task<ActionResult<ConversationDto>> CreateConversation(CreateConversationRequest request)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            try
            {
                Console.WriteLine($"🔍 Creating conversation for user {userId}");
                Console.WriteLine($"Request: IsGroup={request.IsGroup}, Name={request.Name}, Participants={string.Join(",", request.ParticipantIds)}");

                // Pour les conversations individuelles, vérifier si elle existe déjà
                if (!request.IsGroup && request.ParticipantIds.Count == 1)
                {
                    var otherUserId = request.ParticipantIds.First();

                    // CORRECTION : Requête LINQ simplifiée
                    var existingConversation = await _context.Conversations
                        .Where(c => !c.IsGroup && c.Participants.Count == 2)
                        .Where(c => c.Participants.Any(p => p.UserId == userId) &&
                                   c.Participants.Any(p => p.UserId == otherUserId))
                        .Include(c => c.Participants)
                            .ThenInclude(p => p.User)
                        .FirstOrDefaultAsync();

                    if (existingConversation != null)
                    {
                        Console.WriteLine($"✅ Conversation already exists: {existingConversation.ConversationId}");
                        return await GetConversationDto(existingConversation.ConversationId, userId.Value);
                    }
                }

                // Créer la conversation
                var conversation = new Conversation
                {
                    Name = request.Name ?? (request.IsGroup ? "Nouveau groupe" : "Discussion"),
                    IsGroup = request.IsGroup,
                    CreatedAt = DateTime.UtcNow
                };

                _context.Conversations.Add(conversation);
                await _context.SaveChangesAsync();

                Console.WriteLine($"✅ Created conversation {conversation.ConversationId}");

                // Ajouter les participants (créateur + autres)
                var allParticipantIds = new List<int> { userId.Value };
                allParticipantIds.AddRange(request.ParticipantIds);
                allParticipantIds = allParticipantIds.Distinct().ToList();

                var participants = allParticipantIds.Select(participantId => new ConversationParticipant
                {
                    ConversationId = conversation.ConversationId,
                    UserId = participantId,
                    JoinedAt = DateTime.UtcNow
                }).ToList();

                _context.ConversationParticipants.AddRange(participants);
                await _context.SaveChangesAsync();

                Console.WriteLine($"✅ Added {participants.Count} participants to conversation {conversation.ConversationId}");

                return await GetConversationDto(conversation.ConversationId, userId.Value);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error creating conversation: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                return StatusCode(500, "Erreur lors de la création de la conversation");
            }
        }

        [HttpGet("conversations/{conversationId}/messages")]
        public async Task<ActionResult<List<MessageDto>>> GetMessages(int conversationId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            try
            {
                Console.WriteLine($"🔍 Fetching messages for conversation {conversationId}, user {userId}");

                // Vérifier la participation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ User {userId} is not a participant of conversation {conversationId}");
                    return Forbid();
                }

                var messages = await _context.Messages
                    .Where(m => m.ConversationId == conversationId)
                    .Include(m => m.Sender)
                    .OrderBy(m => m.SentAt)
                    .Select(m => new MessageDto
                    {
                        MessageId = m.MessageId,
                        ConversationId = m.ConversationId,
                        SenderId = m.SenderId,
                        Content = m.Content,
                        SentAt = m.SentAt,
                        SenderUsername = m.Sender.Username
                    })
                    .ToListAsync();

                Console.WriteLine($"✅ Found {messages.Count} messages for conversation {conversationId}");
                return messages;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error fetching messages: {ex.Message}");
                return StatusCode(500, "Erreur serveur");
            }
        }

        // ... (les autres méthodes restent inchangées) ...

        private async Task<ConversationDto> GetConversationDto(int conversationId, int userId)
        {
            try
            {
                var conversation = await _context.Conversations
                    .Where(c => c.ConversationId == conversationId)
                    .Include(c => c.Participants)
                        .ThenInclude(p => p.User)
                    .Include(c => c.Messages.OrderByDescending(m => m.SentAt).Take(1))
                        .ThenInclude(m => m.Sender)
                    .FirstOrDefaultAsync();

                if (conversation == null)
                {
                    return null;
                }

                var lastMessage = conversation.Messages.FirstOrDefault();

                // Calculer l'aperçu du dernier message
                string lastMessagePreview = "Aucun message";
                int? lastMessageSenderId = null;
                string lastMessageSenderName = null;

                if (lastMessage != null)
                {
                    lastMessageSenderId = lastMessage.SenderId;
                    lastMessageSenderName = lastMessage.Sender?.Username;

                    if (lastMessage.SenderId == userId)
                    {
                        lastMessagePreview = $"Vous: {lastMessage.Content}";
                    }
                    else if (conversation.IsGroup && !string.IsNullOrEmpty(lastMessageSenderName))
                    {
                        lastMessagePreview = $"{lastMessageSenderName}: {lastMessage.Content}";
                    }
                    else
                    {
                        lastMessagePreview = lastMessage.Content;
                    }
                }

                // Calculer les messages non lus
                var unreadCount = await _context.Messages
                    .Where(m => m.ConversationId == conversationId &&
                               m.SenderId != userId &&
                               !_context.MessageReads.Any(mr => mr.UserId == userId && mr.MessageId == m.MessageId))
                    .CountAsync();

                // Déterminer le nom à afficher
                string displayName;
                if (conversation.IsGroup)
                {
                    displayName = !string.IsNullOrEmpty(conversation.Name)
                        ? conversation.Name
                        : string.Join(", ", conversation.Participants
                            .Where(p => p.UserId != userId)
                            .Select(p => p.User.Username)
                            .Take(3)) + (conversation.Participants.Count > 4 ? "..." : "");
                }
                else
                {
                    var otherUser = conversation.Participants
                        .FirstOrDefault(p => p.UserId != userId)?.User;
                    displayName = otherUser?.Username ?? "Utilisateur inconnu";
                }

                return new ConversationDto
                {
                    ConversationId = conversation.ConversationId,
                    Name = conversation.Name,
                    DisplayName = displayName,
                    IsGroup = conversation.IsGroup,
                    CreatedAt = conversation.CreatedAt,
                    LastMessage = lastMessage?.Content ?? "",
                    LastMessageTime = lastMessage?.SentAt,
                    LastMessageSenderId = lastMessageSenderId,
                    LastMessageSenderName = lastMessageSenderName,
                    LastMessagePreview = lastMessagePreview,
                    UnreadCount = unreadCount,
                    Participants = conversation.Participants.Select(p => new UserDto
                    {
                        UserId = p.User.UserId,
                        Username = p.User.Username,
                        Email = p.User.Email,
                        DefaultLanguage = p.User.DefaultLanguage,
                        CreatedAt = p.User.CreatedAt
                    }).ToList()
                };
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error in GetConversationDto: {ex.Message}");
                return null;
            }
        }
    }
}