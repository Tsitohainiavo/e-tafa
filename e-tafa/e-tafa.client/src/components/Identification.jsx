/* eslint-disable no-unused-vars */
import React, { useState } from "react";
import {
    Box, Button, Card, CardContent, Checkbox,
    Container, FormControlLabel, IconButton,
    InputAdornment, Snackbar, TextField,
    Typography, Alert, CircularProgress,
    styled, Grid, Divider, Fade, Slide
} from "@mui/material";
import { FaEye, FaEyeSlash, FaGoogle, FaUser, FaEnvelope, FaLock, FaComments, FaPaperPlane } from "react-icons/fa";
import axios from "axios";
import { useNavigate } from "react-router-dom";

const StyledCard = styled(Card)(({ theme }) => ({
    maxWidth: 450,
    width: '100%',
    padding: theme.spacing(3),
    borderRadius: 12,
    boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
    background: 'linear-gradient(145deg, #ffffff, #f5f5f5)',
    [theme.breakpoints.down('sm')]: {
        padding: theme.spacing(2),
        margin: theme.spacing(2),
    },
}));

const API_BASE_URL = "http://localhost:5259/api";

const StyledButton = styled(Button)(({ theme }) => ({
    borderRadius: 25,
    textTransform: 'none',
    padding: theme.spacing(1.5, 4),
    fontWeight: 600,
    fontSize: '1rem',
    boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
    transition: 'all 0.3s ease',
    '&:hover': {
        transform: 'translateY(-2px)',
        boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
    },
}));

const StyledTextField = styled(TextField)(({ theme }) => ({
    '& .MuiOutlinedInput-root': {
        borderRadius: 10,
        backgroundColor: '#f9f9f9',
        transition: 'all 0.3s ease',
        '&:hover': {
            backgroundColor: '#fff',
            boxShadow: '0 0 0 2px rgba(18,140,126,0.1)',
        },
        '&.Mui-focused': {
            boxShadow: '0 0 0 2px rgba(18,140,126,0.2)',
        },
    },
    '& .MuiInputLabel-root': {
        color: '#667781',
        fontWeight: 500,
    },
}));

const Identification = () => {
    const navigate = useNavigate();
    const [isRegister, setIsRegister] = useState(true);
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: '',
        confirmPassword: '',
    });
    const [errors, setErrors] = useState({
        username: '',
        email: '',
        password: '',
        confirmPassword: '',
        terms: '',
    });
    const [showPassword, setShowPassword] = useState(false);
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [loading, setLoading] = useState(false);
    const [snackbar, setSnackbar] = useState({
        open: false,
        message: '',
        severity: 'info',
    });

    const validateField = (name, value) => {
        let error = '';
        switch (name) {
            case 'username':
                if (!value) error = 'Le nom d’utilisateur est requis';
                else if (value.length < 3) error = 'Minimum 3 caractères';
                else if (!/^[a-zA-Z0-9]+$/.test(value)) error = 'Lettres et chiffres uniquement';
                break;
            case 'email':
                if (!value) error = 'L’email est requis';
                else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) error = 'Email invalide';
                break;
            case 'password':
                if (!value) error = 'Le mot de passe est requis';
                else if (value.length < 8) error = 'Minimum 8 caractères';
                else if (!/[A-Z]/.test(value)) error = 'Doit contenir une majuscule';
                else if (!/[0-9]/.test(value)) error = 'Doit contenir un chiffre';
                else if (!/[!@#$%^&*]/.test(value)) error = 'Doit contenir un caractère spécial';
                break;
            case 'confirmPassword':
                if (value !== formData.password) error = 'Les mots de passe ne correspondent pas';
                break;
            case 'terms':
                if (!termsAccepted) error = 'Vous devez accepter les conditions';
                break;
            default:
                break;
        }
        return error;
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData({ ...formData, [name]: value });
        setErrors({ ...errors, [name]: validateField(name, value) });
    };

    const handleTermsChange = (e) => {
        setTermsAccepted(e.target.checked);
        setErrors({ ...errors, terms: validateField('terms', e.target.checked) });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const newErrors = {
            username: validateField('username', formData.username),
            email: validateField('email', formData.email),
            password: validateField('password', formData.password),
            confirmPassword: validateField('confirmPassword', formData.confirmPassword),
            terms: validateField('terms', termsAccepted),
        };

        setErrors(newErrors);

        if (Object.values(newErrors).every((error) => !error) && termsAccepted) {
            setLoading(true);
            try {
                console.log("Sending registration data:", {
                    username: formData.username,
                    email: formData.email,
                    password: formData.password
                });
                const response = await axios.post("http://localhost:5259/api/auth/register", {
                    username: formData.username,
                    email: formData.email,
                    password: formData.password
                }, {
                    headers: {
                        "Content-Type": "application/json"
                    }
                });
                console.log("Registration response:", response.data);
                setSnackbar({
                    open: true,
                    message: "Inscription réussie! Vous pouvez maintenant vous connecter",
                    severity: "success"
                });
                setIsRegister(false);
                setFormData({ username: '', email: '', password: '', confirmPassword: '' });
                setTermsAccepted(false);
            } catch (error) {
                console.error("Registration error:", error.response?.data || error.message);
                setSnackbar({
                    open: true,
                    message: error.response?.data?.detail || "Une erreur est survenue lors de la création du compte",
                    severity: "error"
                });
            } finally {
                setLoading(false);
            }
        }
    };

    const handleLoginSubmit = async (e) => {
        e.preventDefault();
        const newErrors = {
            email: validateField('email', formData.email),
            password: validateField('password', formData.password),
        };

        setErrors(newErrors);

        if (Object.values(newErrors).every((error) => !error)) {
            setLoading(true);
            try {
                console.log("Sending login data:", {
                    email: formData.email,
                    password: formData.password
                });
                const response = await axios.post(`${API_BASE_URL}/auth/login`, {
                    email: formData.email,
                    password: formData.password
                }, {
                    headers: {
                        "Content-Type": "application/json"
                    }
                });
                console.log("Login response:", response.data);

                // Stockage sécurisé du token et user
                if (response.data.accessToken && response.data.user) {
                    localStorage.setItem("token", response.data.accessToken);
                    localStorage.setItem("user", JSON.stringify(response.data.user));
                    console.log("Token stored:", response.data.accessToken);
                    console.log("User stored:", response.data.user);

                    setSnackbar({
                        open: true,
                        message: "Connexion réussie!",
                        severity: "success"
                    });
                    navigate("/ChatPage");
                } else {
                    throw new Error("Données de connexion manquantes");
                }
            } catch (error) {
                console.error("Login error:", error.response?.data || error.message);
                setSnackbar({
                    open: true,
                    message: error.response?.data?.detail || error.response?.data || "Email ou mot de passe invalide",
                    severity: "error"
                });
            } finally {
                setLoading(false);
            }
        }
    };

    const handleCloseSnackbar = () => {
        setSnackbar({ ...snackbar, open: false });
    };

    const handleGoogleLogin = () => {
        alert("Connexion Google non implémentée");
    };

    return (
        <Container maxWidth="sm" sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Fade in={true} timeout={1000}>
                <StyledCard>
                    <CardContent>
                        <Slide direction="down" in={true} timeout={800}>
                            <Box sx={{ textAlign: 'center', mb: 3 }}>
                                <Typography variant="h4" sx={{ fontWeight: 'bold', color: '#128C7E' }}>
                                    {isRegister ? "Créer un compte" : "Se connecter"}
                                </Typography>
                                <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
                                    {isRegister ? "Rejoignez E-Tafa et discutez instantanément !" : "Connectez-vous pour discuter avec vos amis"}
                                </Typography>
                            </Box>
                        </Slide>

                        <Box component="form" onSubmit={isRegister ? handleSubmit : handleLoginSubmit}>
                            <Grid container spacing={2}>
                                {isRegister && (
                                    <Grid item xs={12}>
                                        <StyledTextField
                                            fullWidth
                                            label="Nom d'utilisateur"
                                            name="username"
                                            value={formData.username}
                                            onChange={handleChange}
                                            error={!!errors.username}
                                            helperText={errors.username}
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start">
                                                        <FaUser color="#667781" />
                                                    </InputAdornment>
                                                ),
                                            }}
                                        />
                                    </Grid>
                                )}
                                <Grid item xs={12}>
                                    <StyledTextField
                                        fullWidth
                                        label="Email"
                                        name="email"
                                        type="email"
                                        value={formData.email}
                                        onChange={handleChange}
                                        error={!!errors.email}
                                        helperText={errors.email}
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <FaEnvelope color="#667781" />
                                                </InputAdornment>
                                            ),
                                        }}
                                    />
                                </Grid>
                                <Grid item xs={12}>
                                    <StyledTextField
                                        fullWidth
                                        label="Mot de passe"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={formData.password}
                                        onChange={handleChange}
                                        error={!!errors.password}
                                        helperText={errors.password}
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <FaLock color="#667781" />
                                                </InputAdornment>
                                            ),
                                            endAdornment: (
                                                <InputAdornment position="end">
                                                    <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                                                        {showPassword ? <FaEyeSlash color="#667781" /> : <FaEye color="#667781" />}
                                                    </IconButton>
                                                </InputAdornment>
                                            ),
                                        }}
                                    />
                                </Grid>
                                {isRegister && (
                                    <Grid item xs={12}>
                                        <StyledTextField
                                            fullWidth
                                            label="Confirmer le mot de passe"
                                            name="confirmPassword"
                                            type={showPassword ? 'text' : 'password'}
                                            value={formData.confirmPassword}
                                            onChange={handleChange}
                                            error={!!errors.confirmPassword}
                                            helperText={errors.confirmPassword}
                                            InputProps={{
                                                startAdornment: (
                                                    <InputAdornment position="start">
                                                        <FaLock color="#667781" />
                                                    </InputAdornment>
                                                ),
                                                endAdornment: (
                                                    <InputAdornment position="end">
                                                        <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                                                            {showPassword ? <FaEyeSlash color="#667781" /> : <FaEye color="#667781" />}
                                                        </IconButton>
                                                    </InputAdornment>
                                                ),
                                            }}
                                        />
                                    </Grid>
                                )}
                                {isRegister && (
                                    <Grid item xs={12}>
                                        <FormControlLabel
                                            control={
                                                <Checkbox
                                                    checked={termsAccepted}
                                                    onChange={handleTermsChange}
                                                    color="primary"
                                                />
                                            }
                                            label={
                                                <Typography variant="body2" color="textSecondary">
                                                    J'accepte les <a href="#" style={{ color: '#128C7E' }}>conditions d'utilisation</a>
                                                </Typography>
                                            }
                                        />
                                        {errors.terms && (
                                            <Typography variant="caption" color="error" sx={{ ml: 4 }}>
                                                {errors.terms}
                                            </Typography>
                                        )}
                                    </Grid>
                                )}
                                <Grid item xs={12}>
                                    <StyledButton
                                        fullWidth
                                        variant="contained"
                                        color="primary"
                                        type="submit"
                                        disabled={loading}
                                        startIcon={loading ? <CircularProgress size={20} color="inherit" /> : <FaPaperPlane />}
                                    >
                                        {loading ? 'En cours...' : isRegister ? "S'inscrire" : "Se connecter"}
                                    </StyledButton>
                                </Grid>
                                <Grid item xs={12}>
                                    <Divider sx={{ my: 2 }}>
                                        <Typography variant="body2" color="textSecondary">
                                            ou
                                        </Typography>
                                    </Divider>
                                    <StyledButton
                                        fullWidth
                                        variant="outlined"
                                        color="secondary"
                                        startIcon={<FaGoogle />}
                                        onClick={handleGoogleLogin}
                                    >
                                        {isRegister ? "S'inscrire avec Google" : "Se connecter avec Google"}
                                    </StyledButton>
                                </Grid>
                                <Grid item xs={12} sx={{ textAlign: 'center' }}>
                                    <Typography variant="body2" color="textSecondary">
                                        {isRegister ? "Déjà un compte ?" : "Pas encore de compte ?"}
                                        <Button
                                            color="primary"
                                            onClick={() => {
                                                setIsRegister(!isRegister);
                                                setFormData({ username: '', email: '', password: '', confirmPassword: '' });
                                                setErrors({ username: '', email: '', password: '', confirmPassword: '', terms: '' });
                                                setTermsAccepted(false);
                                            }}
                                            sx={{ textTransform: 'none', fontWeight: 600 }}
                                        >
                                            {isRegister ? "Se connecter" : "S'inscrire"}
                                        </Button>
                                    </Typography>
                                </Grid>
                            </Grid>
                        </Box>
                    </CardContent>
                </StyledCard>
            </Fade>

            <Snackbar
                open={snackbar.open}
                autoHideDuration={6000}
                onClose={handleCloseSnackbar}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            >
                <Alert onClose={handleCloseSnackbar} severity={snackbar.severity} sx={{ width: '100%' }}>
                    {snackbar.message}
                </Alert>
            </Snackbar>
        </Container>
    );
};

export default Identification;