using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace ChatApp.API.Models
{
    public class MessageRead
    {
        [Required]
        public int UserId { get; set; }

        [Required]
        public int MessageId { get; set; }

        [Required]
        public DateTime ReadAt { get; set; }

        [ForeignKey("UserId")]
        public User User { get; set; }

        [ForeignKey("MessageId")]
        public Message Message { get; set; }
    }
}