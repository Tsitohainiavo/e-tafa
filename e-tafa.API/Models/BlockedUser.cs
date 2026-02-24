using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ChatApp.API.Models
{
    public class BlockedUser
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int BlockId { get; set; }

        public int UserId { get; set; }
        public User User { get; set; }

        public int BlockedUserId { get; set; }
        public User TargetUser { get; set; }

        public DateTime BlockedAt { get; set; } = DateTime.UtcNow;
    }
}