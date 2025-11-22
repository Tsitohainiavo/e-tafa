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
                    await Clients.Caller.SendAsync("Error", new { message = "HTTP context unavailable" });
                    return;
                }

                // Récupérer le token depuis les query parameters
                var token = httpContext.Request.Query["access_token"].ToString();
                Console.WriteLine($"🔑 Token from query: length={token.Length}, isEmpty={string.IsNullOrEmpty(token)}");

                // Si pas dans query, essayer depuis les headers
                if (string.IsNullOrEmpty(token))
                {
                    var authHeader = httpContext.Request.Headers["Authorization"].ToString();
                    if (!string.IsNullOrEmpty(authHeader) && authHeader.StartsWith("Bearer "))
                    {
                        token = authHeader.Substring("Bearer ".Length).Trim();
                        Console.WriteLine($"🔑 Token from header: length={token.Length}");
                    }
                }

                if (string.IsNullOrEmpty(token))
                {
                    Console.WriteLine("❌ No token found in query or header");
                    await Clients.Caller.SendAsync("Error", new { message = "Token missing" });
                    return;
                }

                // Valider le token
                Console.WriteLine("🔍 Validating token...");
                var userId = _tokenService.ValidateToken(token);

                if (userId == null)
                {
                    Console.WriteLine("❌ Token validation failed");
                    await Clients.Caller.SendAsync("Error", new { message = "Invalid token" });
                    return;
                }

                Console.WriteLine($"✅ Token valid for user: {userId}");

                // Vérifier l'utilisateur
                var user = await _context.Users.FindAsync(userId);
                if (user == null)
                {
                    Console.WriteLine($"❌ User {userId} not found in database");
                    await Clients.Caller.SendAsync("Error", new { message = "User not found" });
                    return;
                }

                // Stocker dans le contexte
                Context.Items["UserId"] = userId;
                Context.Items["User"] = user;

                Console.WriteLine($"✅ User {userId} ({user.Username}) authenticated successfully");

                await Clients.Caller.SendAsync("Connected", new
                {
                    message = "Connected to SignalR hub",
                    userId = userId,
                    username = user.Username
                });

                await base.OnConnectedAsync();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"💥 SignalR Connection Error: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                await Clients.Caller.SendAsync("Error", new { message = $"Connection error: {ex.Message}" });
            }
        }

        public async Task JoinConversation(int conversationId)
        {
            try
            {
                Console.WriteLine($"🎯 JoinConversation called: {conversationId}");

                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    Console.WriteLine("❌ User not authenticated in JoinConversation");
                    await Clients.Caller.SendAsync("Error", new { message = "User not authenticated" });
                    return;
                }

                var userId = (int)userIdObj;
                Console.WriteLine($"👤 User {userId} attempting to join conversation {conversationId}");

                // Vérifier la participation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ User {userId} is not a participant of conversation {conversationId}");
                    await Clients.Caller.SendAsync("Error", new { message = "Not a participant of this conversation" });
                    return;
                }

                // Rejoindre le groupe SignalR
                await Groups.AddToGroupAsync(Context.ConnectionId, conversationId.ToString());
                Console.WriteLine($"✅ User {userId} joined conversation {conversationId}");

                await Clients.Caller.SendAsync("JoinedConversation", new
                {
                    message = $"Joined conversation {conversationId}",
                    conversationId = conversationId
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ JoinConversation Error: {ex.Message}");
                await Clients.Caller.SendAsync("Error", new { message = "Error joining conversation" });
            }
        }

        public async Task SendMessage(int conversationId, string content)
        {
            try
            {
                Console.WriteLine($"📤 SendMessage called: Conv={conversationId}, Content='{content}'");

                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    Console.WriteLine("❌ User not authenticated in SendMessage");
                    await Clients.Caller.SendAsync("Error", new { message = "User not authenticated" });
                    return;
                }

                var userId = (int)userIdObj;
                Console.WriteLine($"👤 User {userId} sending message to conversation {conversationId}");

                // Vérifier la participation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ User {userId} is not a participant of conversation {conversationId}");
                    await Clients.Caller.SendAsync("Error", new { message = "Not a participant of this conversation" });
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

                var messageDto = new MessageDto
                {
                    MessageId = message.MessageId,
                    ConversationId = message.ConversationId,
                    SenderId = message.SenderId,
                    Content = message.Content,
                    SentAt = message.SentAt,
                    SenderUsername = message.Sender.Username
                };

                // Envoyer au groupe SignalR
                await Clients.Group(conversationId.ToString()).SendAsync("ReceiveMessage", messageDto);
                Console.WriteLine($"✅ Message sent to conversation {conversationId} by user {userId}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ SendMessage Error: {ex.Message}");
                await Clients.Caller.SendAsync("Error", new { message = "Error sending message" });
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