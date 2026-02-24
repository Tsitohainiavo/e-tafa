using Microsoft.AspNetCore.SignalR;
using ChatApp.API.Services;
using ChatApp.API.Data;
using ChatApp.API.Models;
using Microsoft.EntityFrameworkCore;
using ChatApp.API.DTOs;

namespace ChatApp.API.Hubs
{
    public class ChatHub : Hub
    {
        private readonly ApplicationDbContext _context;
        private readonly ITokenService _tokenService;

        public ChatHub(ApplicationDbContext context, ITokenService tokenService)
        {
            _context = context;
            _tokenService = tokenService;
        }

        public override async Task OnConnectedAsync()
        {
            try
            {
                Console.WriteLine($"🔌 SignalR Connection: {Context.ConnectionId}");

                var httpContext = Context.GetHttpContext();
                if (httpContext == null)
                {
                    Console.WriteLine("❌ HTTP Context is null");
                    return;
                }

                // Récupérer le token
                var token = httpContext.Request.Query["access_token"].ToString();

                if (string.IsNullOrEmpty(token))
                {
                    var authHeader = httpContext.Request.Headers["Authorization"].ToString();
                    if (!string.IsNullOrEmpty(authHeader) && authHeader.StartsWith("Bearer "))
                    {
                        token = authHeader.Substring("Bearer ".Length).Trim();
                    }
                }

                if (string.IsNullOrEmpty(token))
                {
                    Console.WriteLine("❌ No token found");
                    return;
                }

                // Valider le token
                var userId = _tokenService.ValidateToken(token);
                if (userId == null)
                {
                    Console.WriteLine("❌ Invalid token");
                    return;
                }

                // Stocker dans le contexte
                Context.Items["UserId"] = userId;

                // CORRECTION IMPORTANTE : Ajouter l'utilisateur à tous ses groupes de conversation
                var userConversations = await _context.ConversationParticipants
                    .Where(cp => cp.UserId == userId)
                    .Select(cp => cp.ConversationId)
                    .ToListAsync();

                Console.WriteLine($"👤 User {userId} is in {userConversations.Count} conversations");

                foreach (var convId in userConversations)
                {
                    await Groups.AddToGroupAsync(Context.ConnectionId, convId.ToString());
                    Console.WriteLine($"✅ User {userId} added to conversation group {convId}");
                }

                // Notifier l'utilisateur de la connexion réussie
                await Clients.Caller.SendAsync("Connected", new
                {
                    userId = userId,
                    connectionId = Context.ConnectionId,
                    conversationsCount = userConversations.Count
                });

                await base.OnConnectedAsync();

                Console.WriteLine($"✅ User {userId} connected successfully");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"💥 Connection Error: {ex.Message}");
                Console.WriteLine($"Stack Trace: {ex.StackTrace}");
            }
        }

        public async Task JoinConversation(int conversationId)
        {
            try
            {
                Console.WriteLine($"🎯 JoinConversation called: {conversationId}");

                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    Console.WriteLine("❌ User not authenticated");
                    return;
                }

                var userId = (int)userIdObj;
                Console.WriteLine($"👤 User {userId} joining conversation {conversationId}");

                // Vérifier la participation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ User {userId} is not a participant");
                    return;
                }

                // Rejoindre le groupe
                await Groups.AddToGroupAsync(Context.ConnectionId, conversationId.ToString());
                Console.WriteLine($"✅ User {userId} joined conversation {conversationId}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ JoinConversation Error: {ex.Message}");
            }
        }

        public async Task SendMessage(int conversationId, string content)
        {
            try
            {
                Console.WriteLine($"📤 SendMessage called: Conv={conversationId}, Content='{content}'");

                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    Console.WriteLine("❌ User not authenticated");
                    await Clients.Caller.SendAsync("Error", new { message = "Utilisateur non authentifié" });
                    return;
                }

                var userId = (int)userIdObj;
                Console.WriteLine($"👤 User {userId} sending message to conversation {conversationId}");

                // Vérifier la participation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ User {userId} is not a participant");
                    await Clients.Caller.SendAsync("Error", new { message = "Vous n'êtes pas participant de cette conversation" });
                    return;
                }

                // Créer et sauvegarder le message
                var message = new Message
                {
                    ConversationId = conversationId,
                    SenderId = userId,
                    Content = content,
                    SentAt = DateTime.UtcNow
                };

                _context.Messages.Add(message);
                await _context.SaveChangesAsync();

                // Charger l'expéditeur
                await _context.Entry(message)
                    .Reference(m => m.Sender)
                    .LoadAsync();

                // Récupérer la conversation complète
                var conversation = await _context.Conversations
                    .Include(c => c.Participants)
                        .ThenInclude(p => p.User)
                    .FirstOrDefaultAsync(c => c.ConversationId == conversationId);

                if (conversation == null)
                {
                    Console.WriteLine($"❌ Conversation {conversationId} not found");
                    await Clients.Caller.SendAsync("Error", new { message = "Conversation non trouvée" });
                    return;
                }

                // Créer le DTO de message
                var messageDto = new MessageDto
                {
                    MessageId = message.MessageId,
                    ConversationId = message.ConversationId,
                    SenderId = message.SenderId,
                    Content = message.Content,
                    SentAt = message.SentAt,
                    SenderUsername = message.Sender.Username
                };

                Console.WriteLine($"📨 Message created: ID={messageDto.MessageId}, Sender={messageDto.SenderUsername}");

                // CORRECTION : Éviter les doublons en utilisant un mécanisme unique
                var messageKey = $"msg_{message.MessageId}_{DateTime.UtcNow.Ticks}";

                // 1. Envoyer à tous les participants SAUF l'expéditeur via le groupe
                await Clients.OthersInGroup(conversationId.ToString())
                    .SendAsync("ReceiveMessage", messageDto);

                // 2. Envoyer à l'expéditeur avec un identifiant unique
                await Clients.Caller.SendAsync("ReceiveMessageSingle", new
                {
                    message = messageDto,
                    key = messageKey
                });

                Console.WriteLine($"✅ Message sent - Group: {conversation.Participants.Count} participants");

                // 3. Mettre à jour les conversations pour TOUS les participants
                foreach (var participant in conversation.Participants)
                {
                    var participantId = participant.UserId;

                    // Calculer l'aperçu du message
                    string lastMessagePreview;
                    bool isUnread;

                    if (participantId == userId)
                    {
                        // Pour l'expéditeur
                        lastMessagePreview = $"Vous: {message.Content}";
                        isUnread = false; // L'expéditeur a déjà lu son propre message
                    }
                    else
                    {
                        // Pour les autres participants
                        if (conversation.IsGroup)
                        {
                            lastMessagePreview = $"{message.Sender.Username}: {message.Content}";
                        }
                        else
                        {
                            lastMessagePreview = message.Content;
                        }
                        isUnread = true; // Non lu pour les autres
                    }

                    // Créer le DTO de mise à jour
                    var conversationDto = new ConversationDto
                    {
                        ConversationId = conversation.ConversationId,
                        Name = conversation.Name,
                        DisplayName = conversation.IsGroup ?
                            conversation.Name :
                            conversation.Participants
                                .Where(p => p.UserId != participantId)
                                .Select(p => p.User.Username)
                                .FirstOrDefault() ?? "Unknown",
                        IsGroup = conversation.IsGroup,
                        CreatedAt = conversation.CreatedAt,
                        LastMessage = message.Content,
                        LastMessageTime = message.SentAt,
                        LastMessageSenderId = message.SenderId,
                        LastMessageSenderName = message.Sender.Username,
                        LastMessagePreview = lastMessagePreview,
                        // CORRECTION : Le compteur ne s'incrémente que pour les autres
                        UnreadCount = isUnread ? 1 : 0
                    };

                    // Envoyer la mise à jour au participant
                    await Clients.User(participantId.ToString())
                        .SendAsync("UpdateConversation", conversationDto);

                    Console.WriteLine($"📬 Conversation update sent to participant {participantId} (Unread: {isUnread})");
                }

                // 4. Marquer le message comme lu pour l'expéditeur immédiatement
                var messageRead = new MessageRead
                {
                    UserId = userId,
                    MessageId = message.MessageId,
                    ReadAt = DateTime.UtcNow
                };

                _context.MessageReads.Add(messageRead);
                await _context.SaveChangesAsync();

                Console.WriteLine($"✅ Message process completed for user {userId}");

            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ SendMessage Error: {ex.Message}");
                Console.WriteLine($"Stack Trace: {ex.StackTrace}");

                await Clients.Caller.SendAsync("Error", new
                {
                    message = "Erreur lors de l'envoi du message",
                    details = ex.Message
                });
            }
        }

        public async Task CreateGroup(string groupName, List<int> participantIds)
        {
            try
            {
                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    await Clients.Caller.SendAsync("Error", new { message = "Utilisateur non authentifié" });
                    return;
                }

                var userId = (int)userIdObj;

                // Inclure le créateur dans les participants
                var allParticipantIds = new List<int> { userId };
                allParticipantIds.AddRange(participantIds);

                // Vérifier le nombre minimum de membres
                if (allParticipantIds.Count < 3)
                {
                    await Clients.Caller.SendAsync("Error", new { message = "Un groupe doit contenir au moins 3 membres" });
                    return;
                }

                // Créer la conversation
                var conversation = new Conversation
                {
                    Name = groupName,
                    IsGroup = true,
                    CreatedAt = DateTime.UtcNow
                };

                _context.Conversations.Add(conversation);
                await _context.SaveChangesAsync();

                // Ajouter tous les participants
                var conversationParticipants = allParticipantIds.Select(participantId => new ConversationParticipant
                {
                    ConversationId = conversation.ConversationId,
                    UserId = participantId,
                    JoinedAt = DateTime.UtcNow
                }).ToList();

                _context.ConversationParticipants.AddRange(conversationParticipants);
                await _context.SaveChangesAsync();

                // Notifier tous les participants du nouveau groupe
                foreach (var participantId in allParticipantIds)
                {
                    await Clients.User(participantId.ToString()).SendAsync("NewConversation", new
                    {
                        ConversationId = conversation.ConversationId,
                        Name = groupName,
                        IsGroup = true,
                        CreatedAt = conversation.CreatedAt,
                        LastMessage = "",
                        LastMessageTime = (DateTime?)null,
                        UnreadCount = 0
                    });
                }

                Console.WriteLine($"✅ Group '{groupName}' created by user {userId}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error creating group: {ex.Message}");
                await Clients.Caller.SendAsync("Error", new { message = "Erreur lors de la création du groupe" });
            }
        }

        public async Task UpdateGroupName(int conversationId, string newName)
        {
            try
            {
                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    await Clients.Caller.SendAsync("Error", new { message = "Utilisateur non authentifié" });
                    return;
                }

                var userId = (int)userIdObj;

                // Vérifier que l'utilisateur est bien dans la conversation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    await Clients.Caller.SendAsync("Error", new { message = "Vous n'êtes pas participant de cette conversation" });
                    return;
                }

                // Vérifier que c'est bien un groupe
                var conversation = await _context.Conversations
                    .FirstOrDefaultAsync(c => c.ConversationId == conversationId && c.IsGroup);

                if (conversation == null)
                {
                    await Clients.Caller.SendAsync("Error", new { message = "Conversation de groupe non trouvée" });
                    return;
                }

                // Mettre à jour le nom
                conversation.Name = newName;
                await _context.SaveChangesAsync();

                // Notifier tous les participants du changement de nom
                await Clients.Group(conversationId.ToString()).SendAsync("GroupNameUpdated", new
                {
                    ConversationId = conversationId,
                    NewName = newName,
                    UpdatedBy = userId,
                    UpdatedAt = DateTime.UtcNow
                });

                Console.WriteLine($"✅ Group name updated to '{newName}' by user {userId}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Error updating group name: {ex.Message}");
                await Clients.Caller.SendAsync("Error", new { message = "Erreur lors de la mise à jour du nom" });
            }
        }

        public override async Task OnDisconnectedAsync(Exception exception)
        {
            if (exception != null)
            {
                Console.WriteLine($"🔌 SignalR Disconnected with error: {exception.Message}");
            }
            else
            {
                Console.WriteLine("🔌 SignalR Disconnected normally");
            }

            await base.OnDisconnectedAsync(exception);
        }
    }
}