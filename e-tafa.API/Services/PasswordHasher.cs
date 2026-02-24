namespace ChatApp.API.Services
{
    public static class PasswordHasher
    {
        public static string HashPassword(string password)
        {
            // Utilisation de BCrypt.Net-Next avec un préfixe explicite
            return BCrypt.Net.BCrypt.EnhancedHashPassword(password, 12);
        }

        public static bool VerifyPassword(string password, string hash)
        {
            return BCrypt.Net.BCrypt.EnhancedVerify(password, hash);
        }
    }
}