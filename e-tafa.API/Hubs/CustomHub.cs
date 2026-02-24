using Microsoft.AspNetCore.SignalR;
using ChatApp.API.Services;
using ChatApp.API.Data;
using ChatApp.API.Models;
using Microsoft.EntityFrameworkCore;
using ChatApp.API.DTOs;

namespace ChatApp.API.Hubs
{
    public class CustomHub : Hub
    {
        private readonly ApplicationDbContext _context;
        private readonly ITokenService _tokenService;

        public CustomHub(ApplicationDbContext context, ITokenService tokenService)
        {
            _context = context;
            _tokenService = tokenService;
        }

        public override async Task OnConnectedAsync()
        {
            try
            {
                Console.WriteLine($"🔌 NOUVELLE CONNEXION CUSTOM: {Context.ConnectionId}");

                var httpContext = Context.GetHttpContext();
                if (httpContext == null)
                {
                    Console.WriteLine("❌ Contexte HTTP non disponible");
                    await Clients.Caller.SendAsync("Error", "Contexte HTTP non disponible");
                    return;
                }

                // Récupérer le token depuis query string
                var token = httpContext.Request.Query["access_token"].ToString();
                Console.WriteLine($"🔑 Token reçu (longueur: {token.Length})");

                if (string.IsNullOrEmpty(token))
                {
                    Console.WriteLine("❌ Token manquant");
                    await Clients.Caller.SendAsync("Error", "Token manquant");
                    return;
                }

                // Valider le token manuellement
                Console.WriteLine("🔍 Validation du token...");
                var userId = _tokenService.ValidateToken(token);

                if (userId == null)
                {
                    Console.WriteLine("❌ Token invalide");
                    await Clients.Caller.SendAsync("Error", "Token invalide");
                    return;
                }

                Console.WriteLine($"✅ Token valide pour l'utilisateur: {userId}");

                // Vérifier que l'utilisateur existe
                var user = await _context.Users.FindAsync(userId);
                if (user == null)
                {
                    Console.WriteLine($"❌ Utilisateur {userId} non trouvé en base");
                    await Clients.Caller.SendAsync("Error", "Utilisateur non trouvé");
                    return;
                }

                // Stocker l'userId dans le contexte
                Context.Items["UserId"] = userId;
                Context.Items["User"] = user;

                Console.WriteLine($"✅ Utilisateur {userId} ({user.Username}) connecté avec succès");

                await Clients.Caller.SendAsync("Connected", new
                {
                    message = "Connecté au chat hub",
                    userId = userId,
                    username = user.Username
                });

                await base.OnConnectedAsync();
            }
            catch (Exception ex)
            {
                Console.WriteLine($"💥 ERREUR CRITIQUE dans OnConnectedAsync: {ex.Message}");
                Console.WriteLine($"Stack trace: {ex.StackTrace}");
                await Clients.Caller.SendAsync("Error", $"Erreur de connexion: {ex.Message}");
            }
        }

        public async Task JoinConversation(int conversationId)
        {
            try
            {
                Console.WriteLine($"🎯 JoinConversation appelé: {conversationId}");

                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    await Clients.Caller.SendAsync("Error", "Utilisateur non authentifié");
                    return;
                }

                var userId = (int)userIdObj;
                Console.WriteLine($"👤 Utilisateur {userId} veut rejoindre la conversation {conversationId}");

                // Vérifier que l'utilisateur est participant de la conversation
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    Console.WriteLine($"❌ Utilisateur {userId} n'est pas participant de la conversation {conversationId}");
                    await Clients.Caller.SendAsync("Error", "Vous n'êtes pas participant de cette conversation");
                    return;
                }

                // Ajouter l'utilisateur au groupe
                await Groups.AddToGroupAsync(Context.ConnectionId, conversationId.ToString());
                Console.WriteLine($"✅ Utilisateur {userId} a rejoint la conversation {conversationId}");

                await Clients.Caller.SendAsync("JoinedConversation", new
                {
                    message = $"Rejoint la conversation {conversationId}",
                    conversationId = conversationId
                });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Erreur dans JoinConversation: {ex.Message}");
                await Clients.Caller.SendAsync("Error", "Erreur lors de la jointure de la conversation");
            }
        }

        public async Task SendMessage(int conversationId, string content)
        {
            try
            {
                Console.WriteLine($"📤 SendMessage appelé: Conv={conversationId}, Content='{content}'");

                if (!Context.Items.TryGetValue("UserId", out var userIdObj) || userIdObj == null)
                {
                    await Clients.Caller.SendAsync("Error", "Utilisateur non authentifié");
                    return;
                }

                var userId = (int)userIdObj;

                // Vérifier que l'utilisateur est participant
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    await Clients.Caller.SendAsync("Error", "Vous n'êtes pas participant de cette conversation");
                    return;
                }

                // Créer le message
                var message = new Message
                {
                    ConversationId = conversationId,
                    SenderId = userId,
                    Content = content,
                    SentAt = DateTime.UtcNow
                };

                _context.Messages.Add(message);
                await _context.SaveChangesAsync();

                // Charger les infos de l'expéditeur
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

                // Envoyer à tous les participants du groupe
                await Clients.Group(conversationId.ToString()).SendAsync("ReceiveMessage", messageDto);
                Console.WriteLine($"✅ Message envoyé à la conversation {conversationId} par l'utilisateur {userId}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"❌ Erreur dans SendMessage: {ex.Message}");
                await Clients.Caller.SendAsync("Error", "Erreur lors de l'envoi du message");
            }
        }

        public override async Task OnDisconnectedAsync(Exception exception)
        {
            if (exception != null)
            {
                Console.WriteLine($"🔌 WebSocket déconnecté avec erreur: {exception.Message}");
            }
            else
            {
                Console.WriteLine("🔌 WebSocket déconnecté normalement");
            }

            if (Context.Items.TryGetValue("UserId", out var userIdObj) && userIdObj != null)
            {
                var userId = (int)userIdObj;
                Console.WriteLine($"👤 Utilisateur {userId} déconnecté");
            }

            await base.OnDisconnectedAsync(exception);
        }
    }
}