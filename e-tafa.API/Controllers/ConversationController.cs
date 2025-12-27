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
                //Console.WriteLine($"Token received: {token}");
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
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var conversations = await _context.ConversationParticipants
                .Where(cp => cp.UserId == userId)
                .Select(cp => cp.ConversationId)
                .ToListAsync();

            var conversationDtos = await _context.Conversations
                .Where(c => conversations.Contains(c.ConversationId) &&
                           !c.ArchivedConversations.Any(ac => ac.UserId == userId))
                .Include(c => c.Participants)
                    .ThenInclude(p => p.User)
                .Include(c => c.Messages
                    .OrderByDescending(m => m.SentAt)
                    .Take(1))
                .Select(c => new ConversationDto
                {
                    ConversationId = c.ConversationId,
                    Name = c.Name, // Nom original (pour les groupes)
                    DisplayName = c.IsGroup ?
                        (c.Name ?? string.Join(", ", c.Participants
                            .Where(p => p.UserId != userId)
                            .Select(p => p.User.Username)
                            .Take(3)) +
                            (c.Participants.Count > 4 ? "..." : "")) :
                        // Pour les conversations individuelles : nom de l'autre utilisateur
                        c.Participants
                            .Where(p => p.UserId != userId)
                            .Select(p => p.User.Username)
                            .FirstOrDefault() ?? "Unknown",
                    IsGroup = c.IsGroup,
                    CreatedAt = c.CreatedAt,
                    LastMessage = c.Messages.FirstOrDefault() != null ? c.Messages.First().Content : "",
                    LastMessageTime = c.Messages.FirstOrDefault() != null ? c.Messages.First().SentAt : (DateTime?)null,
                    UnreadCount = 0,
                    Participants = c.Participants.Select(p => new UserDto
                    {
                        UserId = p.User.UserId,
                        Username = p.User.Username,
                        Email = p.User.Email,
                        DefaultLanguage = p.User.DefaultLanguage,
                        CreatedAt = p.User.CreatedAt
                    }).ToList()
                })
                .OrderByDescending(c => c.LastMessageTime ?? c.CreatedAt)
                .ToListAsync();

            return conversationDtos;
        }

        [HttpPost("conversations")]
        public async Task<ActionResult<ConversationDto>> CreateConversation(CreateConversationRequest request)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            // Pour les groupes
            if (request.IsGroup)
            {
                // Vérifier le nombre minimum de membres (3 minimum)
                var allParticipantIds = new List<int> { userId.Value };
                allParticipantIds.AddRange(request.ParticipantIds);

                // DÉDUPLIQUER la liste des participants
                allParticipantIds = allParticipantIds.Distinct().ToList();

                if (allParticipantIds.Count < 3)
                {
                    return BadRequest("Un groupe doit contenir au moins 3 membres");
                }

                // Vérifier si un groupe identique existe déjà
                var existingGroup = await _context.Conversations
                    .Where(c => c.IsGroup && c.Name == request.Name)
                    .Include(c => c.Participants)
                    .FirstOrDefaultAsync();

                if (existingGroup != null)
                {
                    var existingParticipantIds = existingGroup.Participants.Select(p => p.UserId).OrderBy(id => id).ToList();
                    var newParticipantIds = allParticipantIds.OrderBy(id => id).ToList();

                    // Vérifier si les participants sont identiques
                    if (existingParticipantIds.SequenceEqual(newParticipantIds))
                    {
                        return BadRequest("Un groupe avec les mêmes membres existe déjà");
                    }
                }
            }
            else
            {
                // Logique existante pour les conversations individuelles
                if (request.ParticipantIds.Count == 1)
                {
                    var otherUserId = request.ParticipantIds.First();

                    // DÉDUPLIQUER pour les conversations individuelles aussi
                    var participantIds = new List<int> { userId.Value, otherUserId }.Distinct().ToList();

                    var existingConversation = await _context.ConversationParticipants
                        .Where(cp => cp.UserId == userId &&
                                    _context.ConversationParticipants
                                        .Any(cp2 => cp2.ConversationId == cp.ConversationId &&
                                                   cp2.UserId == otherUserId))
                        .Select(cp => cp.Conversation)
                        .Where(c => !c.IsGroup && c.Participants.Count == 2)
                        .FirstOrDefaultAsync();

                    if (existingConversation != null)
                    {
                        return await GetConversationDto(existingConversation.ConversationId, userId.Value);
                    }
                }
            }

            // Générer un nom pour la conversation
            string conversationName;
            if (request.IsGroup)
            {
                conversationName = request.Name ?? "Nouveau groupe";
            }
            else
            {
                var otherUserId = request.ParticipantIds.First();
                var otherUser = await _context.Users.FindAsync(otherUserId);
                conversationName = otherUser?.Username ?? "Discussion privée";
            }

            var conversation = new Conversation
            {
                Name = conversationName,
                IsGroup = request.IsGroup,
                CreatedAt = DateTime.UtcNow
            };

            _context.Conversations.Add(conversation);
            await _context.SaveChangesAsync();

            // CORRECTION : DÉDUPLIQUER les participants avant de les ajouter
            var uniqueParticipantIds = new List<int> { userId.Value };
            uniqueParticipantIds.AddRange(request.ParticipantIds);
            uniqueParticipantIds = uniqueParticipantIds.Distinct().ToList();

            // Ajouter TOUS les participants (créateur inclus) après déduplication
            var participants = uniqueParticipantIds.Select(participantId => new ConversationParticipant
            {
                ConversationId = conversation.ConversationId,
                UserId = participantId,
                JoinedAt = DateTime.UtcNow
            }).ToList();

            _context.ConversationParticipants.AddRange(participants);
            await _context.SaveChangesAsync();

            return await GetConversationDto(conversation.ConversationId, userId.Value);
        }

        [HttpGet("conversations/{conversationId}/messages")]
        public async Task<ActionResult<List<MessageDto>>> GetMessages(int conversationId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var isParticipant = await _context.ConversationParticipants
                .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

            if (!isParticipant)
                return Forbid();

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

            return messages;
        }

        [HttpGet("conversations/{conversationId}/participants")]
        public async Task<ActionResult<List<int>>> GetParticipants(int conversationId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var isParticipant = await _context.ConversationParticipants
                .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

            if (!isParticipant)
                return Forbid();

            var participantIds = await _context.ConversationParticipants
                .Where(cp => cp.ConversationId == conversationId)
                .Select(cp => cp.UserId)
                .ToListAsync();

            return participantIds;
        }

        [HttpPost("conversations/block")]
        public async Task<ActionResult> BlockUser(BlockUserRequest request)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            if (userId == request.BlockedUserId)
                return BadRequest("Vous ne pouvez pas vous bloquer vous-même");

            var existingBlock = await _context.BlockedUsers
                .FirstOrDefaultAsync(bu => bu.UserId == userId && bu.BlockedUserId == request.BlockedUserId);

            if (existingBlock != null)
                return Ok("Utilisateur déjà bloqué");

            var blockedUser = new BlockedUser
            {
                UserId = userId.Value,
                BlockedUserId = request.BlockedUserId,
                BlockedAt = DateTime.UtcNow
            };

            _context.BlockedUsers.Add(blockedUser);
            await _context.SaveChangesAsync();

            return Ok("Utilisateur bloqué avec succès");
        }

        [HttpDelete("conversations/block/{blockedUserId}")]
        public async Task<ActionResult> UnblockUser(int blockedUserId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var block = await _context.BlockedUsers
                .FirstOrDefaultAsync(bu => bu.UserId == userId && bu.BlockedUserId == blockedUserId);

            if (block == null)
                return NotFound("Blocage non trouvé");

            _context.BlockedUsers.Remove(block);
            await _context.SaveChangesAsync();

            return Ok("Utilisateur débloqué avec succès");
        }

        [HttpGet("conversations/blocked")]
        public async Task<ActionResult<List<object>>> GetBlockedUsers()
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var blockedUsers = await _context.BlockedUsers
                .Where(bu => bu.UserId == userId)
                .Include(bu => bu.TargetUser)
                .Select(bu => new
                {
                    UserId = bu.BlockedUserId,
                    Username = bu.TargetUser.Username
                })
                .ToListAsync();

            return Ok(blockedUsers);
        }

        [HttpPost("conversations/archive")]
        public async Task<ActionResult> ArchiveConversation(ArchiveRequest request)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var isParticipant = await _context.ConversationParticipants
                .AnyAsync(cp => cp.ConversationId == request.ConversationId && cp.UserId == userId);

            if (!isParticipant)
                return Forbid();

            var existingArchive = await _context.ArchivedConversations
                .FirstOrDefaultAsync(ac => ac.UserId == userId && ac.ConversationId == request.ConversationId);

            if (existingArchive != null)
                return Ok("Conversation déjà archivée");

            var archivedConversation = new ArchivedConversation
            {
                UserId = userId.Value,
                ConversationId = request.ConversationId,
                ArchivedAt = DateTime.UtcNow
            };

            _context.ArchivedConversations.Add(archivedConversation);
            await _context.SaveChangesAsync();

            return Ok("Conversation archivée avec succès");
        }

        [HttpDelete("conversations/archive/{conversationId}")]
        public async Task<ActionResult> UnarchiveConversation(int conversationId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var archive = await _context.ArchivedConversations
                .FirstOrDefaultAsync(ac => ac.UserId == userId && ac.ConversationId == conversationId);

            if (archive == null)
                return NotFound("Archive non trouvée");

            _context.ArchivedConversations.Remove(archive);
            await _context.SaveChangesAsync();

            return Ok("Conversation désarchivée avec succès");
        }

        [HttpGet("conversations/archived")]
        public async Task<ActionResult<List<ConversationDto>>> GetArchivedConversations()
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            // Correction de la requête LINQ
            var archivedConversationIds = await _context.ArchivedConversations
                .Where(ac => ac.UserId == userId)
                .Select(ac => ac.ConversationId)
                .ToListAsync();

            var archivedConversations = await _context.Conversations
                .Where(c => archivedConversationIds.Contains(c.ConversationId))
                .Include(c => c.Participants)
                    .ThenInclude(p => p.User)
                .Include(c => c.Messages
                    .OrderByDescending(m => m.SentAt)
                    .Take(1))
                .Select(c => new ConversationDto
                {
                    ConversationId = c.ConversationId,
                    Name = c.Name ?? (c.IsGroup ?
                        string.Join(", ", c.Participants
                            .Where(p => p.UserId != userId)
                            .Select(p => p.User.Username)
                            .Take(3)) +
                        (c.Participants.Count > 4 ? "..." : "") :
                        c.Participants
                            .FirstOrDefault(p => p.UserId != userId)
                            .User.Username ?? "Unknown"),
                    IsGroup = c.IsGroup,
                    CreatedAt = c.CreatedAt,
                    LastMessage = c.Messages.FirstOrDefault() != null ? c.Messages.First().Content : "",
                    LastMessageTime = c.Messages.FirstOrDefault() != null ? c.Messages.First().SentAt : (DateTime?)null,
                    UnreadCount = 0
                })
                .ToListAsync();

            return archivedConversations;
        }

        [HttpDelete("conversations/{conversationId}")]
        public async Task<ActionResult> DeleteConversation(int conversationId)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            var isParticipant = await _context.ConversationParticipants
                .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

            if (!isParticipant)
                return Forbid();

            var conversation = await _context.Conversations
                .Include(c => c.Participants)
                .FirstOrDefaultAsync(c => c.ConversationId == conversationId);

            if (conversation == null)
                return NotFound();

            if (conversation.IsGroup)
            {
                _context.Conversations.Remove(conversation);
            }
            else
            {
                var participant = conversation.Participants.FirstOrDefault(p => p.UserId == userId);
                if (participant != null)
                {
                    _context.ConversationParticipants.Remove(participant);
                }
            }

            await _context.SaveChangesAsync();
            return Ok("Conversation supprimée avec succès");
        }

        [HttpPut("conversations/{conversationId}/name")]
        public async Task<ActionResult> UpdateGroupName(int conversationId, UpdateGroupNameRequest request)
        {
            var userId = GetUserIdFromToken();
            if (userId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            try
            {
                var conversation = await _context.Conversations
                    .FirstOrDefaultAsync(c => c.ConversationId == conversationId && c.IsGroup);

                if (conversation == null)
                {
                    return NotFound("Conversation de groupe non trouvée");
                }

                // Vérifier que l'utilisateur est participant
                var isParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (!isParticipant)
                {
                    return Forbid();
                }

                conversation.Name = request.NewName;
                await _context.SaveChangesAsync();

                return Ok(new { message = "Nom du groupe mis à jour avec succès" });
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error updating group name: {ex.Message}");
                return StatusCode(500, "Erreur lors de la mise à jour du nom");
            }
        }

        [HttpDelete("conversations/{conversationId}/participants/{userId}")]
        public async Task<ActionResult> RemoveGroupParticipant(int conversationId, int userId)
        {
            var currentUserId = GetUserIdFromToken();
            if (currentUserId == null)
            {
                return Unauthorized("Token invalide ou manquant");
            }

            try
            {
                var conversation = await _context.Conversations
                    .FirstOrDefaultAsync(c => c.ConversationId == conversationId && c.IsGroup);

                if (conversation == null)
                {
                    return NotFound("Conversation de groupe non trouvée");
                }

                // Vérifier que l'utilisateur courant est bien dans le groupe
                var isCurrentUserParticipant = await _context.ConversationParticipants
                    .AnyAsync(cp => cp.ConversationId == conversationId && cp.UserId == currentUserId);

                if (!isCurrentUserParticipant)
                {
                    return Forbid();
                }

                // Trouver le participant à retirer
                var participantToRemove = await _context.ConversationParticipants
                    .FirstOrDefaultAsync(cp => cp.ConversationId == conversationId && cp.UserId == userId);

                if (participantToRemove == null)
                {
                    return NotFound("Participant non trouvé");
                }

                // Empêcher de se retirer soi-même (optionnel)
                if (userId == currentUserId)
                {
                    return BadRequest("Vous ne pouvez pas vous retirer vous-même");
                }

                _context.ConversationParticipants.Remove(participantToRemove);
                await _context.SaveChangesAsync();

                return Ok("Membre retiré du groupe avec succès");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Error removing group participant: {ex.Message}");
                return StatusCode(500, "Erreur lors du retrait du membre");
            }
        }

        public class UpdateGroupNameRequest
        {
            public string NewName { get; set; } = string.Empty;
        }

        private async Task<ConversationDto> GetConversationDto(int conversationId, int userId)
        {
            return await _context.Conversations
                .Where(c => c.ConversationId == conversationId)
                .Include(c => c.Participants)
                    .ThenInclude(p => p.User)
                .Include(c => c.Messages
                    .OrderByDescending(m => m.SentAt)
                    .Take(1))
                .Select(c => new ConversationDto
                {
                    ConversationId = c.ConversationId,
                    Name = c.Name,
                    DisplayName = c.IsGroup ?
                        (c.Name ?? string.Join(", ", c.Participants
                            .Where(p => p.UserId != userId)
                            .Select(p => p.User.Username)
                            .Take(3)) +
                            (c.Participants.Count > 4 ? "..." : "")) :
                        c.Participants
                            .Where(p => p.UserId != userId)
                            .Select(p => p.User.Username)
                            .FirstOrDefault() ?? "Unknown",
                    IsGroup = c.IsGroup,
                    CreatedAt = c.CreatedAt,
                    LastMessage = c.Messages.FirstOrDefault() != null ? c.Messages.First().Content : "",
                    LastMessageTime = c.Messages.FirstOrDefault() != null ? c.Messages.First().SentAt : (DateTime?)null,
                    UnreadCount = 0,
                    Participants = c.Participants.Select(p => new UserDto
                    {
                        UserId = p.User.UserId,
                        Username = p.User.Username,
                        Email = p.User.Email,
                        DefaultLanguage = p.User.DefaultLanguage,
                        CreatedAt = p.User.CreatedAt
                    }).ToList()
                })
                .FirstOrDefaultAsync();
        }
    }
}