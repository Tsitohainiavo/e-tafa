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
    public class AuthController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ITokenService _tokenService;

        public AuthController(ApplicationDbContext context, ITokenService tokenService)
        {
            _context = context;
            _tokenService = tokenService;
        }
        [HttpPost("register")]
        public async Task<ActionResult<AuthResponse>> Register(RegisterRequest request)
        {
            // Validation manuelle
            if (string.IsNullOrWhiteSpace(request.Username) || request.Username.Length < 3)
                return BadRequest("Le nom d'utilisateur doit contenir au moins 3 caractères");

            if (!IsValidEmail(request.Email))
                return BadRequest("Format d'email invalide");

            if (request.Password.Length < 8)
                return BadRequest("Le mot de passe doit contenir au moins 8 caractères");

            if (await _context.Users.AnyAsync(u => u.Username == request.Username))
                return BadRequest("Nom d'utilisateur déjà utilisé");

            if (await _context.Users.AnyAsync(u => u.Email == request.Email))
                return BadRequest("Email déjà utilisé");

            var user = new User
            {
                Username = request.Username.Trim(),
                Email = request.Email.ToLower().Trim(),
                PasswordHash = PasswordHasher.HashPassword(request.Password),
                DefaultLanguage = "en",
                CreatedAt = DateTime.UtcNow
            };

            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            var token = _tokenService.CreateToken(user);
            var userDto = new UserDto
            {
                UserId = user.UserId,
                Username = user.Username,
                Email = user.Email,
                DefaultLanguage = user.DefaultLanguage,
                CreatedAt = user.CreatedAt
            };

            return new AuthResponse
            {
                AccessToken = token,
                User = userDto
            };
        }

        [HttpPost("login")]
        public async Task<ActionResult<AuthResponse>> Login(LoginRequest request)
        {
            var user = await _context.Users
                .FirstOrDefaultAsync(u => u.Email == request.Email);

            if (user == null || !PasswordHasher.VerifyPassword(request.Password, user.PasswordHash))
                return Unauthorized("Email ou mot de passe incorrect");

            var token = _tokenService.CreateToken(user);
            var userDto = new UserDto
            {
                UserId = user.UserId,
                Username = user.Username,
                Email = user.Email,
                DefaultLanguage = user.DefaultLanguage,
                CreatedAt = user.CreatedAt
            };

            return new AuthResponse
            {
                AccessToken = token,
                User = userDto
            };
        }

        [HttpGet("users")]
        public async Task<ActionResult<object>> GetUsers()
        {
            var users = await _context.Users
                .Select(u => new UserDto
                {
                    UserId = u.UserId,
                    Username = u.Username,
                    Email = u.Email,
                    DefaultLanguage = u.DefaultLanguage,
                    CreatedAt = u.CreatedAt
                })
                .ToListAsync();

            return new { users };
        }

        private bool IsValidEmail(string email)
        {
            try
            {
                var addr = new System.Net.Mail.MailAddress(email);
                return addr.Address == email;
            }
            catch
            {
                return false;
            }
        }

    }
}