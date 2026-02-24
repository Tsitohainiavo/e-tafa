using Microsoft.EntityFrameworkCore;
using ChatApp.API.Models;

namespace ChatApp.API.Data
{
    public class ApplicationDbContext : DbContext
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : base(options) { }

        public DbSet<User> Users { get; set; }
        public DbSet<Conversation> Conversations { get; set; }
        public DbSet<Message> Messages { get; set; }
        public DbSet<ConversationParticipant> ConversationParticipants { get; set; }
        public DbSet<BlockedUser> BlockedUsers { get; set; }
        public DbSet<ArchivedConversation> ArchivedConversations { get; set; }
        public DbSet<MessageRead> MessageReads { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // User configuration
            modelBuilder.Entity<User>(entity =>
            {
                entity.HasIndex(u => u.Username).IsUnique();
                entity.HasIndex(u => u.Email).IsUnique();
            });

            // Conversation configuration
            modelBuilder.Entity<Conversation>(entity =>
            {
                // Configuration optionnelle pour la table Conversations
            });

            // Message configuration
            modelBuilder.Entity<Message>(entity =>
            {
                entity.HasIndex(m => m.ConversationId);
                entity.HasIndex(m => m.SenderId);
                entity.HasIndex(m => m.SentAt);

                entity.HasOne(m => m.Conversation)
                      .WithMany(c => c.Messages)
                      .HasForeignKey(m => m.ConversationId)
                      .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(m => m.Sender)
                      .WithMany(u => u.Messages)
                      .HasForeignKey(m => m.SenderId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            // ConversationParticipant configuration
            modelBuilder.Entity<ConversationParticipant>(entity =>
            {
                entity.HasIndex(cp => new { cp.ConversationId, cp.UserId }).IsUnique();
                entity.HasIndex(cp => cp.ConversationId);
                entity.HasIndex(cp => cp.UserId);

                entity.HasOne(cp => cp.Conversation)
                      .WithMany(c => c.Participants)
                      .HasForeignKey(cp => cp.ConversationId)
                      .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(cp => cp.User)
                      .WithMany(u => u.ConversationParticipants)
                      .HasForeignKey(cp => cp.UserId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            // BlockedUser configuration
            modelBuilder.Entity<BlockedUser>(entity =>
            {
                entity.HasIndex(bu => bu.UserId);
                entity.HasIndex(bu => new { bu.UserId, bu.BlockedUserId }).IsUnique();

                entity.HasOne(bu => bu.User)
                      .WithMany(u => u.BlockedUsers)
                      .HasForeignKey(bu => bu.UserId)
                      .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(bu => bu.TargetUser)
                      .WithMany(u => u.BlockedByUsers)
                      .HasForeignKey(bu => bu.BlockedUserId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            // ArchivedConversation configuration
            modelBuilder.Entity<ArchivedConversation>(entity =>
            {
                entity.HasIndex(ac => ac.UserId);
                entity.HasIndex(ac => new { ac.UserId, ac.ConversationId }).IsUnique();

                entity.HasOne(ac => ac.User)
                      .WithMany(u => u.ArchivedConversations)
                      .HasForeignKey(ac => ac.UserId)
                      .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(ac => ac.Conversation)
                      .WithMany(c => c.ArchivedConversations)
                      .HasForeignKey(ac => ac.ConversationId)
                      .OnDelete(DeleteBehavior.Cascade);
            });

            modelBuilder.Entity<MessageRead>(entity =>
            {
                entity.HasKey(mr => new { mr.UserId, mr.MessageId });

                entity.HasOne(mr => mr.User)
                    .WithMany()
                    .HasForeignKey(mr => mr.UserId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(mr => mr.Message)
                    .WithMany()
                    .HasForeignKey(mr => mr.MessageId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }
    }
}