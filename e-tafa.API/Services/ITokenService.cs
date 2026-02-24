using ChatApp.API.Models;

namespace ChatApp.API.Services
{
    public interface ITokenService
    {
        string CreateToken(User user);
        int? ValidateToken(string token);
    }
}