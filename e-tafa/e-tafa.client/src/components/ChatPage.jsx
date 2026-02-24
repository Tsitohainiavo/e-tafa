/* eslint-disable no-control-regex */
/* eslint-disable no-dupe-keys */
/* eslint-disable no-unused-vars */
import React, { useState, useEffect, useRef } from 'react';
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import {
    AppBar, Toolbar, IconButton, TextField, CircularProgress,
    List, ListItem, ListItemAvatar, Avatar, Dialog, DialogTitle,
    ListItemText, Badge, Box, Button, DialogActions, Chip,
    Select, MenuItem, InputAdornment, Paper, AvatarGroup, ListItemButton,
    useMediaQuery, ThemeProvider, createTheme, Menu, MenuItem as MuiMenuItem,
    Typography, Drawer, useTheme, Divider, DialogContent,
    Switch, FormControlLabel, Popover,
    Snackbar, Alert
} from '@mui/material';
import {
    Search, Send, Language, ArrowBack,
    Circle as CircleOnline, CheckCircle,
    Chat, People, Settings, Edit,
    MoreVert, EmojiEmotions, AttachFile,
    Menu as MenuIcon, Logout, Close, GroupAdd,
    Archive, Block, PersonRemove
} from '@mui/icons-material';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

// WhatsApp-inspired theme
const theme = createTheme({
    palette: {
        primary: { main: '#128C7E' },
        secondary: { main: '#25D366' },
        background: {
            default: '#F0F2F5',
            paper: '#FFFFFF'
        },
        text: {
            primary: '#3B4A54',
            secondary: '#667781'
        }
    },
    shape: { borderRadius: 8 },
    typography: {
        fontFamily: '"Segoe UI", "Helvetica Neue", sans-serif',
        body1: { fontSize: '0.95rem' },
        body2: { fontSize: '0.85rem', color: '#667781' }
    },
    components: {
        MuiAppBar: {
            styleOverrides: {
                root: {
                    backgroundColor: '#F0F2F5',
                    color: '#3B4A54',
                    boxShadow: 'none',
                    borderBottom: '1px solid #E0E0E0'
                }
            }
        },
        MuiPaper: {
            styleOverrides: {
                root: {
                    borderRadius: 0,
                    boxShadow: 'none'
                }
            }
        },
        MuiListItem: {
            styleOverrides: {
                root: {
                    '&:hover': {
                        backgroundColor: '#F5F5F5'
                    }
                }
            }
        },
        MuiDrawer: {
            styleOverrides: {
                paper: {
                    width: '70px',
                    backgroundColor: '#F0F2F5',
                    borderRight: '1px solid #E0E0E0'
                }
            }
        }
    }
});

const ChatPage = () => {
    const navigate = useNavigate();

    // États principaux
    const [activeChat, setActiveChat] = useState(null);
    const [message, setMessage] = useState('');
    const [language, setLanguage] = useState('fr');
    const [search, setSearch] = useState('');
    const [activeTab, setActiveTab] = useState('chats');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);

    // Paramètres
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [vibrationEnabled, setVibrationEnabled] = useState(true);
    const [notificationEnabled, setNotificationEnabled] = useState(true);

    // Menus
    const [anchorEl, setAnchorEl] = useState(null);
    const [peopleMenuAnchorEl, setPeopleMenuAnchorEl] = useState(null);

    // Tri et filtres
    const [sortOption, setSortOption] = useState('all');

    // Gestion des groupes
    const [newGroupOpen, setNewGroupOpen] = useState(false);
    const [groupSearch, setGroupSearch] = useState('');
    const [selectedUsers, setSelectedUsers] = useState([]);

    // États pour les modales de groupe
    const [groupMembersModalOpen, setGroupMembersModalOpen] = useState(false);
    const [groupNameModalOpen, setGroupNameModalOpen] = useState(false);
    const [newGroupName, setNewGroupName] = useState('');

    // Données
    const [blockedUsers, setBlockedUsers] = useState([]);
    const [archivedConversations, setArchivedConversations] = useState([]);
    const [conversations, setConversations] = useState([]);
    const [users, setUsers] = useState([]);
    const [messages, setMessages] = useState({});
    const [currentUser, setCurrentUser] = useState(null);
    const [unreadCounts, setUnreadCounts] = useState({});
    const messagesEndRef = useRef(null);

    // SignalR
    const [connection, setConnection] = useState(null);
    const [isConnected, setIsConnected] = useState(false);

    // Notifications
    const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'info' });

    const muiTheme = useTheme();
    const isMobile = useMediaQuery(muiTheme.breakpoints.down('sm'));
    const isTablet = useMediaQuery(muiTheme.breakpoints.between('sm', 'md'));
    const isLargeScreen = useMediaQuery(muiTheme.breakpoints.up('md'));

    const API_BASE_URL = "http://localhost:5259/api";

    // Axios instance with interceptor
    const axiosInstance = axios.create({
        baseURL: API_BASE_URL
    });

    // Add interceptor to include token dynamically
    axiosInstance.interceptors.request.use(
        (config) => {
            const token = localStorage.getItem('token');
            if (token) {
                config.headers.Authorization = `Bearer ${token}`;
            }
            return config;
        },
        (error) => {
            return Promise.reject(error);
        }
    );

    // Fetch initial data
    useEffect(() => {
        const user = JSON.parse(localStorage.getItem('user'));
        if (!user || !localStorage.getItem('token')) {
            navigate('/');
            return;
        }
        setCurrentUser(user);

        fetchAllData();

        // Demander la permission pour les notifications
        if ('Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission();
        }

        // Initialiser SignalR global
        initializeSignalRConnection(user.userId);

        return () => {
            if (connection) {
                connection.stop();
            }
        };
    }, [navigate]);

    // Initialize SignalR connection
    const initializeSignalRConnection = async (userId) => {
        try {
            const token = localStorage.getItem('token');

            const newConnection = new HubConnectionBuilder()
                .withUrl(`http://localhost:5259/chatHub`, {
                    accessTokenFactory: () => token,
                    skipNegotiation: true,
                    transport: 1 // WebSocket transport
                })
                .configureLogging(LogLevel.Information)
                .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
                .build();

            // Cache pour éviter les doublons
            const processedMessages = new Map();
            const processedConversationUpdates = new Map();

            // Setup event handlers
            newConnection.on("Connected", (data) => {
                console.log("✅ SignalR Connected:", data);
                setIsConnected(true);

                // Notifier l'utilisateur
                setSnackbar({
                    open: true,
                    message: 'Connecté en temps réel',
                    severity: 'success'
                });
            });

            // CORRECTION : Gestion des messages des autres utilisateurs
            newConnection.on("ReceiveMessage", (message) => {
                const messageKey = `msg_${message.messageId}_${message.conversationId}`;

                // Vérifier si ce message n'a pas déjà été traité
                if (processedMessages.has(messageKey)) {
                    console.log("⚠️ Ignoring duplicate received message:", message.messageId);
                    return;
                }

                processedMessages.set(messageKey, Date.now());
                console.log("💬 Message received from others:", message);

                // Nettoyer les anciennes entrées (plus vieilles que 30 secondes)
                const now = Date.now();
                for (const [key, timestamp] of processedMessages.entries()) {
                    if (now - timestamp > 30000) {
                        processedMessages.delete(key);
                    }
                }

                // Mettre à jour les messages
                setMessages(prev => {
                    const existingMessages = prev[message.conversationId] || [];

                    // Vérifier les doublons par ID
                    const isDuplicate = existingMessages.some(m =>
                        m.messageId === message.messageId
                    );

                    if (isDuplicate) {
                        console.log("⚠️ Duplicate in existing messages");
                        return prev;
                    }

                    return {
                        ...prev,
                        [message.conversationId]: [...existingMessages, message]
                    };
                });

                // Mettre à jour les conversations uniquement si ce n'est pas notre message
                if (message.senderId !== userId) {
                    setConversations(prev =>
                        prev.map(conv => {
                            if (conv.conversationId === message.conversationId) {
                                const isGroup = conv.isGroup;
                                const lastMessagePreview = isGroup
                                    ? `${message.senderUsername}: ${message.content}`
                                    : message.content;

                                // Incrémenter uniquement si ce n'est pas notre message ET si la conversation n'est pas active
                                const shouldIncrementUnread =
                                    message.senderId !== userId &&
                                    message.conversationId !== activeChat;

                                return {
                                    ...conv,
                                    lastMessage: message.content,
                                    lastMessagePreview: lastMessagePreview,
                                    lastMessageSenderId: message.senderId,
                                    lastMessageSenderName: message.senderUsername,
                                    lastMessageTime: message.sentAt,
                                    unreadCount: shouldIncrementUnread ?
                                        (conv.unreadCount || 0) + 1 :
                                        conv.unreadCount
                                };
                            }
                            return conv;
                        }).sort((a, b) =>
                            new Date(b.lastMessageTime || b.createdAt) - new Date(a.lastMessageTime || a.createdAt)
                        )
                    );

                    // Afficher notification si pas dans la conversation active
                    if (message.conversationId !== activeChat && message.senderId !== userId) {
                        showMessageNotification(message);
                    }
                }
            });

            // CORRECTION : Gestion séparée des messages envoyés par soi-même
            newConnection.on("ReceiveMessageSingle", (data) => {
                const { message, key } = data;
                const messageKey = `sent_${message.messageId}_${message.conversationId}`;

                if (processedMessages.has(messageKey)) {
                    console.log("⚠️ Ignoring duplicate sent message:", message.messageId);
                    return;
                }

                processedMessages.set(messageKey, Date.now());
                console.log("📤 Message sent by me (confirmed):", message);

                // Mettre à jour les messages (optimistic update déjà fait, mais on confirme)
                setMessages(prev => {
                    const existingMessages = prev[message.conversationId] || [];

                    // Vérifier si le message existe déjà (optimistic update)
                    const existingIndex = existingMessages.findIndex(m =>
                        m.messageId === message.messageId ||
                        (m.content === message.content && m.senderId === userId)
                    );

                    if (existingIndex !== -1) {
                        // Remplacer le message temporaire par le message réel du serveur
                        const updatedMessages = [...existingMessages];
                        updatedMessages[existingIndex] = message;

                        return {
                            ...prev,
                            [message.conversationId]: updatedMessages
                        };
                    }

                    // Sinon, ajouter normalement
                    return {
                        ...prev,
                        [message.conversationId]: [...existingMessages, message]
                    };
                });

                // Mettre à jour la conversation pour l'expéditeur
                setConversations(prev =>
                    prev.map(conv => {
                        if (conv.conversationId === message.conversationId) {
                            return {
                                ...conv,
                                lastMessage: message.content,
                                lastMessagePreview: `Vous: ${message.content}`,
                                lastMessageSenderId: message.senderId,
                                lastMessageSenderName: message.senderUsername,
                                lastMessageTime: message.sentAt,
                                unreadCount: 0 // Pas de notification pour soi-même
                            };
                        }
                        return conv;
                    }).sort((a, b) =>
                        new Date(b.lastMessageTime || b.createdAt) - new Date(a.lastMessageTime || a.createdAt)
                    )
                );
            });

            // CORRECTION : Événement de confirmation d'envoi
            newConnection.on("MessageSentSuccess", (data) => {
                console.log("✅ Message confirmed by server:", data);
                // Optionnel : afficher un snackbar de confirmation
                setSnackbar({
                    open: true,
                    message: 'Message envoyé',
                    severity: 'success',
                    autoHideDuration: 2000
                });
            });

            newConnection.on("NewConversation", (newConversation) => {
                console.log("💬 New conversation received:", newConversation);

                setConversations(prev => {
                    // Éviter les doublons
                    if (!prev.find(c => c.conversationId === newConversation.conversationId)) {
                        return [{
                            ...newConversation,
                            unreadCount: 0,
                            lastMessagePreview: 'Aucun message',
                            sortKey: newConversation.createdAt
                        }, ...prev].sort((a, b) =>
                            new Date(b.lastMessageTime || b.createdAt) - new Date(a.lastMessageTime || a.createdAt)
                        );
                    }
                    return prev;
                });
            });

            // CORRECTION : Gestion robuste des mises à jour de conversation
            newConnection.on("UpdateConversation", (updatedConversation) => {
                const updateKey = `conv_${updatedConversation.conversationId}_${updatedConversation.lastMessageTime}`;

                if (processedConversationUpdates.has(updateKey)) {
                    console.log("⚠️ Ignoring duplicate conversation update");
                    return;
                }

                processedConversationUpdates.set(updateKey, Date.now());
                console.log("🔄 Conversation updated:", updatedConversation);

                setConversations(prev => {
                    // Trouver et remplacer la conversation existante
                    const index = prev.findIndex(c => c.conversationId === updatedConversation.conversationId);

                    if (index !== -1) {
                        const currentConv = prev[index];

                        // CORRECTION IMPORTANTE : Logique d'incrémentation corrigée
                        let newUnreadCount = currentConv.unreadCount || 0;

                        // Ne pas incrémenter si :
                        // 1. C'est notre propre message (sender = current user)
                        // 2. La conversation est active (on est en train de la regarder)
                        // 3. Le dernier message sender est nous-mêmes
                        const isOurOwnMessage =
                            updatedConversation.lastMessageSenderId === userId ||
                            updatedConversation.lastMessagePreview?.startsWith('Vous:');

                        const isActiveConversation = updatedConversation.conversationId === activeChat;

                        if (!isOurOwnMessage && !isActiveConversation) {
                            // Incrémenter seulement si ce n'est pas notre message ET qu'on n'est pas dans la conversation
                            newUnreadCount = (currentConv.unreadCount || 0) + 1;
                            console.log(`Le unreadCount est : ${currentConv.unreadCount}`)
                        } else if (isActiveConversation || isOurOwnMessage) {
                            // Réinitialiser à 0 si c'est notre message ou si la conversation est active
                            newUnreadCount = 0;
                        }

                        // Mettre à jour la conversation existante
                        const updated = [...prev];
                        updated[index] = {
                            ...currentConv,
                            lastMessage: updatedConversation.lastMessage,
                            lastMessagePreview: updatedConversation.lastMessagePreview,
                            lastMessageTime: updatedConversation.lastMessageTime,
                            lastMessageSenderId: updatedConversation.lastMessageSenderId,
                            lastMessageSenderName: updatedConversation.lastMessageSenderName,
                            unreadCount: newUnreadCount
                        };

                        return updated.sort((a, b) =>
                            new Date(b.lastMessageTime || b.createdAt) - new Date(a.lastMessageTime || a.createdAt)
                        );
                    } else {
                        // Ajouter comme nouvelle conversation
                        return [{
                            ...updatedConversation,
                            unreadCount: updatedConversation.lastMessageSenderId === userId ? 0 : 1
                        }, ...prev].sort((a, b) =>
                            new Date(b.lastMessageTime || b.createdAt) - new Date(a.lastMessageTime || a.createdAt)
                        );
                    }
                });
            });

            newConnection.on("GroupNameUpdated", (data) => {
                console.log("🔄 Group name updated:", data);
                setConversations(prev =>
                    prev.map(conv =>
                        conv.conversationId === data.conversationId
                            ? { ...conv, name: data.newName, displayName: data.newName }
                            : conv
                    )
                );

                setSnackbar({
                    open: true,
                    message: `Nom du groupe mis à jour: "${data.newName}"`,
                    severity: 'success'
                });
            });

            newConnection.on("Error", (error) => {
                console.error("❌ SignalR Error:", error);
                setSnackbar({
                    open: true,
                    message: error.message || 'Erreur SignalR',
                    severity: 'error'
                });
            });

            // CORRECTION : Gestion améliorée de la reconnexion
            newConnection.onreconnecting((error) => {
                console.log("🔄 SignalR reconnecting...", error);
                setIsConnected(false);

                setSnackbar({
                    open: true,
                    message: 'Connexion perdue, tentative de reconnexion...',
                    severity: 'warning',
                    autoHideDuration: 3000
                });
            });

            newConnection.onreconnected((connectionId) => {
                console.log("✅ SignalR reconnected:", connectionId);
                setIsConnected(true);

                // Vider les caches à la reconnexion
                processedMessages.clear();
                processedConversationUpdates.clear();

                // Rejoindre les conversations actives
                if (activeChat) {
                    newConnection.invoke("JoinConversation", activeChat).catch(err =>
                        console.error("Error rejoining conversation:", err)
                    );
                }

                // Rejoindre toutes les conversations
                conversations.forEach(conv => {
                    newConnection.invoke("JoinConversation", conv.conversationId).catch(err =>
                        console.error(`Error rejoining conversation ${conv.conversationId}:`, err)
                    );
                });

                setSnackbar({
                    open: true,
                    message: 'Reconnecté',
                    severity: 'success',
                    autoHideDuration: 2000
                });
            });

            newConnection.onclose((error) => {
                console.log("🔌 SignalR connection closed:", error);
                setIsConnected(false);

                if (error) {
                    setSnackbar({
                        open: true,
                        message: 'Connexion interrompue',
                        severity: 'error'
                    });

                    // Tentative de reconnexion automatique
                    setTimeout(() => {
                        if (!isConnected) {
                            console.log("🔄 Attempting to reconnect...");
                            initializeSignalRConnection(userId);
                        }
                    }, 5000);
                }
            });

            // Start connection
            await newConnection.start();
            setConnection(newConnection);
            setIsConnected(true);

            console.log("✅ SignalR connection established");

            // Rejoindre toutes les conversations au démarrage
            setTimeout(async () => {
                if (conversations.length > 0) {
                    console.log(`Joining ${conversations.length} conversations...`);

                    for (const conv of conversations) {
                        try {
                            await newConnection.invoke("JoinConversation", conv.conversationId);
                            console.log(`✅ Joined conversation ${conv.conversationId}`);
                        } catch (err) {
                            console.error(`❌ Error joining conversation ${conv.conversationId}:`, err);
                        }
                    }
                }
            }, 1000);

        } catch (error) {
            console.error("❌ SignalR connection failed:", error);

            setSnackbar({
                open: true,
                message: 'Échec de connexion en temps réel',
                severity: 'error'
            });

            // Tentative de reconnexion
            setTimeout(() => {
                console.log("🔄 Retrying SignalR connection...");
                initializeSignalRConnection(userId);
            }, 5000);
        }
    };

    // Fetch all data function
    const fetchAllData = async () => {
        try {
            await Promise.all([
                fetchConversations(),
                fetchUsers(),
                fetchBlockedUsers(),
                fetchArchivedConversations()
            ]);
        } catch (error) {
            console.error('Error fetching data:', error);
        }
    };

    // Fonction pour les notifications
    const showMessageNotification = (message) => {
        if (!document.hidden && Notification.permission === 'granted' && notificationEnabled) {
            const notification = new Notification('Nouveau message', {
                body: `${message.senderUsername}: ${message.content}`,
                icon: '/favicon.ico',
                tag: message.conversationId
            });

            notification.onclick = () => {
                window.focus();
                setActiveChat(message.conversationId);
                notification.close();
            };

            setTimeout(() => notification.close(), 5000);
        }
    };

    // Fetch conversations with unread counts
    const fetchConversations = async () => {
        try {
            const response = await axiosInstance.get('/conversation/conversations');
            console.log('Conversations response:', response.data);

            // Calculer les messages non lus pour chaque conversation
            const conversationsWithUnread = await Promise.all(
                response.data.map(async conv => {
                    // Récupérer le dernier message lu
                    const lastReadResponse = await axiosInstance.get(
                        `/conversation/conversations/${conv.conversationId}/lastread`
                    ).catch(() => ({ data: { lastReadMessageId: 0 } }));

                    const lastReadMessageId = lastReadResponse.data.lastReadMessageId || 0;

                    // Récupérer tous les messages pour calculer les non lus
                    const messagesResponse = await axiosInstance.get(
                        `/conversation/conversations/${conv.conversationId}/messages`
                    ).catch(() => ({ data: [] }));

                    const allMessages = messagesResponse.data || [];
                    const unreadMessages = allMessages.filter(msg =>
                        msg.messageId > lastReadMessageId &&
                        msg.senderId !== currentUser?.userId
                    );

                    const unreadCount = unreadMessages.length;

                    // Déterminer le dernier aperçu de message
                    const lastMessage = allMessages[allMessages.length - 1];
                    let lastMessagePreview = 'Aucun message';

                    if (lastMessage) {
                        const isCurrentUserSender = lastMessage.senderId === currentUser?.userId;
                        if (isCurrentUserSender) {
                            lastMessagePreview = `Vous: ${lastMessage.content}`;
                        } else if (conv.isGroup) {
                            lastMessagePreview = `${lastMessage.senderUsername}: ${lastMessage.content}`;
                        } else {
                            lastMessagePreview = lastMessage.content;
                        }
                    }

                    return {
                        ...conv,
                        unreadCount,
                        lastMessagePreview,
                        sortKey: conv.lastMessageTime || conv.createdAt
                    };
                })
            );

            // Trier par date (le plus récent en premier)
            const sortedConversations = conversationsWithUnread.sort(
                (a, b) => new Date(b.sortKey) - new Date(a.sortKey)
            );

            setConversations(sortedConversations);

        } catch (error) {
            console.error('Error fetching conversations:', error);
            if (error.response?.status === 401) {
                handleSessionExpired();
            }
        }
    };

    // Fetch users
    const fetchUsers = async () => {
        try {
            const response = await axiosInstance.get('/auth/users');
            setUsers(response.data.users || []);
        } catch (error) {
            console.error('Error fetching users:', error);
        }
    };

    // Fetch blocked users
    const fetchBlockedUsers = async () => {
        try {
            const response = await axiosInstance.get('/conversation/conversations/blocked');
            setBlockedUsers(response.data || []);
        } catch (error) {
            console.error('Error fetching blocked users:', error);
        }
    };

    // Fetch archived conversations
    const fetchArchivedConversations = async () => {
        try {
            const response = await axiosInstance.get('/conversation/conversations/archived');
            setArchivedConversations(response.data || []);
        } catch (error) {
            console.error('Error fetching archived conversations:', error);
        }
    };

    // Handle session expired
    const handleSessionExpired = () => {
        setSnackbar({
            open: true,
            message: 'Session expirée. Veuillez vous reconnecter.',
            severity: 'error'
        });
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/');
    };

    // Join conversation when active chat changes
    useEffect(() => {
        if (activeChat && connection && isConnected) {
            joinConversation(activeChat);
            markConversationAsRead(activeChat);
        }
    }, [activeChat, connection, isConnected]);

    const joinConversation = async (conversationId) => {
        try {
            if (connection && isConnected) {
                await connection.invoke("JoinConversation", conversationId);
                console.log(`✅ Joined conversation ${conversationId}`);
            }
        } catch (error) {
            console.error("❌ Error joining conversation:", error);
        }
    };

    // Mark conversation as read
    const markConversationAsRead = async (conversationId) => {
        try {
            // Mettre à jour le compteur de non lus localement
            setConversations(prev =>
                prev.map(conv =>
                    conv.conversationId === conversationId
                        ? { ...conv, unreadCount: 0 }
                        : conv
                )
            );

            // Enregistrer le dernier message lu sur le serveur
            const messagesInConversation = messages[conversationId] || [];
            if (messagesInConversation.length > 0) {
                const lastMessageId = Math.max(...messagesInConversation.map(m => m.messageId));
                await axiosInstance.post(`/conversation/conversations/${conversationId}/markasread`, {
                    lastReadMessageId: lastMessageId
                }).catch(err => console.error('Error marking as read:', err));
            }
        } catch (error) {
            console.error('Error marking conversation as read:', error);
        }
    };

    // Fetch messages for active chat
    useEffect(() => {
        if (activeChat) {
            fetchMessages(activeChat);
        }
    }, [activeChat]);

    const fetchMessages = async (conversationId) => {
        try {
            const response = await axiosInstance.get(`/conversation/conversations/${conversationId}/messages`);
            setMessages(prev => ({ ...prev, [conversationId]: response.data }));

            // Faire défiler vers le bas après chargement
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        } catch (error) {
            console.error('Error fetching messages:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors du chargement des messages.',
                severity: 'error'
            });
        }
    };

    // Composant Modal pour les membres du groupe
    const GroupMembersModal = ({ open, onClose, conversationId, currentUser, onContactMember, onRemoveMember }) => {
        const [members, setMembers] = useState([]);
        const [loading, setLoading] = useState(false);
        const [memberMenuAnchor, setMemberMenuAnchor] = useState(null);
        const [selectedMember, setSelectedMember] = useState(null);

        const fetchGroupMembers = async () => {
            if (!conversationId) return;

            setLoading(true);
            try {
                const response = await axiosInstance.get(`/conversation/conversations/${conversationId}/participants`);
                const participantIds = response.data;

                // Récupérer tous les utilisateurs d'abord
                const allUsersResponse = await axiosInstance.get('/auth/users');
                const allUsers = allUsersResponse.data.users || [];

                // Mapper les participants avec les utilisateurs existants
                const membersDetails = participantIds.map(userId => {
                    const user = allUsers.find(u => u.userId === userId);
                    return user || { userId, username: 'Utilisateur inconnu', email: '' };
                });

                setMembers(membersDetails);
            } catch (error) {
                console.error('Error fetching group members:', error);
                setSnackbar({
                    open: true,
                    message: 'Erreur lors du chargement des membres',
                    severity: 'error'
                });
            } finally {
                setLoading(false);
            }
        };

        useEffect(() => {
            if (open) {
                fetchGroupMembers();
            }
        }, [open, conversationId]);

        const handleMemberClick = (event, member) => {
            setMemberMenuAnchor(event.currentTarget);
            setSelectedMember(member);
        };

        const handleMemberMenuClose = () => {
            setMemberMenuAnchor(null);
            setSelectedMember(null);
        };

        const handleContact = () => {
            if (selectedMember) {
                onContactMember(selectedMember);
                handleMemberMenuClose();
                onClose();
            }
        };

        const handleRemove = async () => {
            if (selectedMember) {
                await onRemoveMember(selectedMember);
                handleMemberMenuClose();
                fetchGroupMembers();
            }
        };

        const isCurrentUser = (member) => {
            if (!currentUser || !member) return false;
            return member.userId === currentUser.userId;
        };

        return (
            <>
                <Dialog
                    open={open}
                    onClose={onClose}
                    maxWidth="sm"
                    fullWidth
                    PaperProps={{
                        sx: {
                            borderRadius: '12px',
                            background: 'linear-gradient(135deg, #ffffff 0%, #f8f9fa 100%)',
                            boxShadow: '0 10px 40px rgba(0,0,0,0.1)',
                            maxHeight: '80vh'
                        }
                    }}
                >
                    <DialogTitle sx={{
                        pb: 1,
                        background: 'linear-gradient(135deg, #128C7E 0%, #25D366 100%)',
                        color: 'white',
                        position: 'relative',
                        overflow: 'hidden'
                    }}>
                        <Typography variant="h6" sx={{ fontWeight: 600, zIndex: 1, position: 'relative' }}>
                            👥 Membres du groupe ({members.length})
                        </Typography>
                        <Box sx={{
                            position: 'absolute',
                            top: 0,
                            right: 0,
                            width: '100px',
                            height: '100px',
                            background: 'rgba(255,255,255,0.1)',
                            borderRadius: '50%',
                            transform: 'translate(30px, -30px)'
                        }} />
                    </DialogTitle>

                    <DialogContent sx={{ pt: 3, pb: 2 }}>
                        {loading ? (
                            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                                <CircularProgress sx={{ color: '#128C7E' }} />
                            </Box>
                        ) : (
                            <List sx={{ pt: 0 }}>
                                {members.map((member) => (
                                    <ListItemButton
                                        key={member.userId}
                                        onClick={(e) => handleMemberClick(e, member)}
                                        sx={{
                                            borderRadius: '8px',
                                            mb: 1,
                                            border: '1px solid #f0f0f0',
                                            '&:hover': {
                                                backgroundColor: '#f8f9fa',
                                                borderColor: '#128C7E'
                                            }
                                        }}
                                    >
                                        <ListItemAvatar>
                                            <Avatar sx={{
                                                backgroundColor: isCurrentUser(member) ? '#128C7E' : '#25D366',
                                                width: 40,
                                                height: 40
                                            }}>
                                                {member.username[0]}
                                            </Avatar>
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <Typography
                                                        variant="body1"
                                                        sx={{
                                                            fontWeight: 600,
                                                            color: isCurrentUser(member) ? '#128C7E' : '#333'
                                                        }}
                                                    >
                                                        {member.username}
                                                    </Typography>
                                                    {isCurrentUser(member) && (
                                                        <Chip
                                                            label="Vous"
                                                            size="small"
                                                            color="primary"
                                                            variant="outlined"
                                                        />
                                                    )}
                                                </Box>
                                            }
                                            secondary={
                                                <Typography variant="body2" color="text.secondary">
                                                    {member.email}
                                                </Typography>
                                            }
                                        />
                                        <IconButton size="small">
                                            <MoreVert />
                                        </IconButton>
                                    </ListItemButton>
                                ))}
                            </List>
                        )}
                    </DialogContent>

                    <DialogActions sx={{ px: 3, pb: 3 }}>
                        <Button
                            onClick={onClose}
                            variant="outlined"
                            sx={{
                                borderRadius: '20px',
                                textTransform: 'none',
                                px: 3,
                                borderColor: '#ddd',
                                color: '#666'
                            }}
                        >
                            Fermer
                        </Button>
                    </DialogActions>
                </Dialog>

                <Menu
                    anchorEl={memberMenuAnchor}
                    open={Boolean(memberMenuAnchor)}
                    onClose={handleMemberMenuClose}
                    PaperProps={{
                        sx: {
                            borderRadius: '8px',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.1)'
                        }
                    }}
                >
                    <MuiMenuItem onClick={handleContact} disabled={!selectedMember || isCurrentUser(selectedMember)}>
                        <Send sx={{ fontSize: 18, mr: 1, color: '#128C7E' }} />
                        Contacter
                    </MuiMenuItem>
                    <MuiMenuItem
                        onClick={handleRemove}
                        disabled={!selectedMember || isCurrentUser(selectedMember)}
                        sx={{ color: '#ff4444' }}
                    >
                        <PersonRemove sx={{ fontSize: 18, mr: 1 }} />
                        Supprimer du groupe
                    </MuiMenuItem>
                </Menu>
            </>
        );
    };

    // Composant Modal pour changement de nom
    const GroupNameModal = ({ open, onClose, currentName, onSave }) => {
        const [name, setName] = useState(currentName);
        const [saving, setSaving] = useState(false);

        useEffect(() => {
            setName(currentName);
        }, [currentName]);

        const handleSave = async () => {
            if (name.trim() && name !== currentName) {
                setSaving(true);
                await onSave(name.trim());
                setSaving(false);
            }
            onClose();
        };

        const handleClose = () => {
            setName(currentName);
            onClose();
        };

        return (
            <Dialog
                open={open}
                onClose={handleClose}
                maxWidth="sm"
                fullWidth
                PaperProps={{
                    sx: {
                        borderRadius: '12px',
                        background: 'linear-gradient(135deg, #ffffff 0%, #f8f9fa 100%)',
                        boxShadow: '0 10px 40px rgba(0,0,0,0.1)'
                    }
                }}
            >
                <DialogTitle sx={{
                    pb: 1,
                    background: 'linear-gradient(135deg, #128C7E 0%, #25D366 100%)',
                    color: 'white',
                    position: 'relative',
                    overflow: 'hidden'
                }}>
                    <Typography variant="h6" sx={{ fontWeight: 600, zIndex: 1, position: 'relative' }}>
                        ✏️ Modifier le nom du groupe
                    </Typography>
                    <Box sx={{
                        position: 'absolute',
                        top: 0,
                        right: 0,
                        width: '100px',
                        height: '100px',
                        background: 'rgba(255,255,255,0.1)',
                        borderRadius: '50%',
                        transform: 'translate(30px, -30px)'
                    }} />
                </DialogTitle>

                <DialogContent sx={{ pt: 3, pb: 2 }}>
                    <Box sx={{ textAlign: 'center', mb: 2 }}>
                        <Avatar sx={{
                            width: 60,
                            height: 60,
                            mx: 'auto',
                            mb: 2,
                            background: 'linear-gradient(135deg, #128C7E 0%, #25D366 100%)',
                            fontSize: '24px'
                        }}>
                            <Edit sx={{ fontSize: 30 }} />
                        </Avatar>
                        <Typography variant="body2" color="text.secondary">
                            Donnez un nouveau nom à votre groupe
                        </Typography>
                    </Box>

                    <TextField
                        fullWidth
                        variant="outlined"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Entrez le nouveau nom du groupe..."
                        InputProps={{
                            sx: {
                                borderRadius: '8px',
                                backgroundColor: '#f8f9fa',
                                '&:focus-within': {
                                    backgroundColor: 'white',
                                    boxShadow: '0 0 0 2px #128C7E'
                                }
                            }
                        }}
                        inputProps={{
                            maxLength: 50
                        }}
                        autoFocus
                    />

                    <Box sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        mt: 1,
                        px: 1
                    }}>
                        <Typography variant="caption" color="text.secondary">
                            {name.length}/50 caractères
                        </Typography>
                        {name !== currentName && name.trim() && (
                            <Chip
                                label="Modifié"
                                size="small"
                                color="primary"
                                variant="outlined"
                            />
                        )}
                    </Box>
                </DialogContent>

                <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
                    <Button
                        onClick={handleClose}
                        variant="outlined"
                        sx={{
                            borderRadius: '20px',
                            textTransform: 'none',
                            px: 3,
                            borderColor: '#ddd',
                            color: '#666'
                        }}
                    >
                        Annuler
                    </Button>
                    <Button
                        onClick={handleSave}
                        variant="contained"
                        disabled={!name.trim() || name === currentName || saving}
                        sx={{
                            borderRadius: '20px',
                            textTransform: 'none',
                            px: 3,
                            background: 'linear-gradient(135deg, #128C7E 0%, #25D366 100%)',
                            '&:hover': {
                                background: 'linear-gradient(135deg, #0C7D6F 0%, #1DA851 100%)',
                                boxShadow: '0 4px 12px rgba(18, 140, 126, 0.3)'
                            },
                            '&:disabled': {
                                background: '#ccc'
                            }
                        }}
                    >
                        {saving ? (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <CircularProgress size={16} color="inherit" />
                                Enregistrement...
                            </Box>
                        ) : (
                            'Enregistrer'
                        )}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    };

    // Start conversation with user
    const startConversation = async (user) => {
        try {
            console.log(`Current User: ${currentUser.userId}, Target User: ${user.userId}`);

            const participantIds = [user.userId]
                .filter((value, index, self) => self.indexOf(value) === index);

            console.log('Participant IDs:', participantIds);

            const response = await axiosInstance.post('/conversation/conversations', {
                Name: user.username,
                IsGroup: false,
                ParticipantIds: participantIds
            });

            const newConversation = response.data;

            // Ajouter la conversation avec les données initiales
            setConversations(prev => {
                const updated = prev.filter(c => c.conversationId !== newConversation.conversationId);
                return [{
                    ...newConversation,
                    unreadCount: 0,
                    lastMessagePreview: 'Aucun message',
                    sortKey: newConversation.createdAt
                }, ...updated];
            });

            setActiveChat(newConversation.conversationId);
            setActiveTab('chats');

            setSnackbar({
                open: true,
                message: `Conversation démarrée avec ${user.username}`,
                severity: 'success'
            });
        } catch (error) {
            console.error('Error starting conversation:', error);
            if (error.response?.data?.errors) {
                console.error('Validation errors:', error.response.data.errors);
            }
            setSnackbar({
                open: true,
                message: 'Erreur lors du démarrage de la conversation',
                severity: 'error'
            });
        }
    };

    // Send message avec SignalR
    const handleSend = async () => {
        if (message.trim() === '' || !connection || !isConnected || !activeChat) {
            console.log('Cannot send message - no connection or active chat');
            return;
        }

        try {
            console.log('📤 Sending message via SignalR:', {
                conversationId: activeChat,
                content: message.trim()
            });

            await connection.invoke('SendMessage', activeChat, message.trim());
            setMessage('');

            // Faire défiler vers le bas après envoi
            setTimeout(() => {
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }, 100);
        } catch (error) {
            console.error('❌ Error sending message:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors de l\'envoi du message.',
                severity: 'error'
            });
        }
    };

    // Handlers pour les membres du groupe
    const handleShowGroupMembers = () => {
        setGroupMembersModalOpen(true);
        handlePeopleMenuClose();
    };

    const handleContactMember = async (member) => {
        try {
            await startConversation(member);
            setSnackbar({
                open: true,
                message: `Conversation démarrée avec ${member.username}`,
                severity: 'success'
            });
        } catch (error) {
            console.error('Error starting conversation with member:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors du démarrage de la conversation',
                severity: 'error'
            });
        }
    };

    const handleRemoveMember = async (member) => {
        try {
            await axiosInstance.delete(`/conversation/conversations/${activeChat}/participants/${member.userId}`);

            setSnackbar({
                open: true,
                message: `${member.username} a été retiré du groupe`,
                severity: 'success'
            });

            fetchConversations();
        } catch (error) {
            console.error('Error removing member:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors du retrait du membre',
                severity: 'error'
            });
        }
    };

    const handleEditGroupName = () => {
        const currentConv = conversations.find(c => c.conversationId === activeChat);
        if (currentConv) {
            setNewGroupName(currentConv.name);
            setGroupNameModalOpen(true);
        }
        handlePeopleMenuClose();
    };

    const updateGroupName = async (conversationId, newName) => {
        try {
            if (!connection || !isConnected) {
                await axiosInstance.put(`/conversation/conversations/${conversationId}/name`, {
                    newName: newName
                });
            } else {
                await connection.invoke('UpdateGroupName', conversationId, newName);
            }

            setConversations(prev =>
                prev.map(conv =>
                    conv.conversationId === conversationId
                        ? { ...conv, name: newName, displayName: newName }
                        : conv
                )
            );

            setSnackbar({
                open: true,
                message: 'Nom du groupe modifié avec succès',
                severity: 'success'
            });
        } catch (error) {
            console.error('Error updating group name:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors de la modification du nom',
                severity: 'error'
            });
        }
    };

    // Menu handlers
    const handleMenuClick = (event) => {
        setAnchorEl(event.currentTarget);
    };

    const handleMenuClose = () => {
        setAnchorEl(null);
    };

    const handlePeopleMenuClick = (event) => {
        setPeopleMenuAnchorEl(event.currentTarget);
    };

    const handlePeopleMenuClose = () => {
        setPeopleMenuAnchorEl(null);
    };

    const handleSortChange = (option) => {
        setSortOption(option);
        handleMenuClose();
    };

    // Filter conversations based on sort option
    const getFilteredConversations = () => {
        let filtered = [...conversations];

        switch (sortOption) {
            case 'unread':
                return filtered.filter(conv => conv.unreadCount > 0);
            case 'groups':
                return filtered.filter(conv => conv.isGroup);
            default:
                return filtered;
        }
    };

    // Search functionality
    const filteredConversations = getFilteredConversations().filter(conv =>
        conv.displayName.toLowerCase().includes(search.toLowerCase()) ||
        (conv.lastMessage && conv.lastMessage.toLowerCase().includes(search.toLowerCase())) ||
        (conv.lastMessagePreview && conv.lastMessagePreview.toLowerCase().includes(search.toLowerCase()))
    );

    const filteredUsers = users.filter(user =>
        user.username.toLowerCase().includes(search.toLowerCase()) ||
        user.email.toLowerCase().includes(search.toLowerCase())
    );

    // Create new group
    const handleCreateGroup = async () => {
        if (selectedUsers.length < 2) {
            setSnackbar({
                open: true,
                message: 'Un groupe doit contenir au moins 3 membres (vous inclus)',
                severity: 'warning'
            });
            return;
        }

        try {
            const allUserNames = [
                currentUser.username,
                ...selectedUsers.map(user => user.username.split(' ')[0])
            ];

            const groupName = allUserNames.join(', ');

            const allParticipantIds = [
                currentUser.userId,
                ...selectedUsers.map(user => user.userId)
            ];

            console.log('Group creation data:', {
                name: groupName,
                isGroup: true,
                participantIds: allParticipantIds,
                totalMembers: allParticipantIds.length
            });

            const response = await axiosInstance.post('/conversation/conversations', {
                Name: groupName,
                IsGroup: true,
                ParticipantIds: allParticipantIds
            });

            console.log('✅ Group created successfully:', response.data);

            const newConversation = response.data;

            // Ajouter la nouvelle conversation avec données initiales
            setConversations(prev => [{
                ...newConversation,
                unreadCount: 0,
                lastMessagePreview: 'Aucun message',
                sortKey: newConversation.createdAt
            }, ...prev]);

            setSelectedUsers([]);
            setGroupSearch('');
            setNewGroupOpen(false);
            setActiveChat(newConversation.conversationId);
            setActiveTab('chats');

            setSnackbar({
                open: true,
                message: `Groupe "${groupName}" créé avec succès`,
                severity: 'success'
            });

        } catch (error) {
            console.error('❌ Error creating group:', error);

            if (error.response?.status === 400) {
                const errorMsg = error.response.data?.message || 'Ce groupe existe peut-être déjà';
                setSnackbar({
                    open: true,
                    message: errorMsg,
                    severity: 'error'
                });
            } else {
                setSnackbar({
                    open: true,
                    message: 'Erreur lors de la création du groupe',
                    severity: 'error'
                });
            }
        }
    };

    // Toggle user selection for new group
    const toggleUserSelection = (user) => {
        setSelectedUsers(prev =>
            prev.find(u => u.userId === user.userId)
                ? prev.filter(u => u.userId !== user.userId)
                : [...prev, user]
        );
    };

    // Filter users for group creation (exclure le currentUser)
    const groupUsers = users.filter(user =>
        user.userId !== currentUser?.userId &&
        (user.username.toLowerCase().includes(groupSearch.toLowerCase()) ||
            user.email.toLowerCase().includes(groupSearch.toLowerCase()))
    );

    // Block user
    const handleBlockUser = async () => {
        try {
            const conv = conversations.find(c => c.conversationId === activeChat);
            if (!conv) return;

            const response = await axiosInstance.get(`/conversation/conversations/${activeChat}/participants`);
            const otherUserId = response.data.find(id => id !== currentUser.userId);
            if (!otherUserId) return;

            await axiosInstance.post('/conversation/conversations/block', { blocked_user_id: otherUserId });
            const blockedUser = users.find(u => u.userId === otherUserId);
            setBlockedUsers([...blockedUsers, { userId: otherUserId, username: blockedUser?.username || conv.displayName }]);
            setConversations(conversations.filter(c => c.conversationId !== activeChat));
            setActiveChat(null);
            handlePeopleMenuClose();
            setSnackbar({
                open: true,
                message: 'Utilisateur bloqué.',
                severity: 'success'
            });
        } catch (error) {
            console.error('Error blocking user:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors du blocage de l\'utilisateur.',
                severity: 'error'
            });
        }
    };

    // Unblock user
    const handleUnblockUser = async (userId) => {
        try {
            await axiosInstance.delete(`/conversation/conversations/block/${userId}`);
            const blockedUser = blockedUsers.find(u => u.userId === userId);
            setBlockedUsers(blockedUsers.filter(u => u.userId !== userId));
            if (blockedUser) {
                await startConversation(blockedUser);
            }
            setSnackbar({
                open: true,
                message: 'Utilisateur débloqué.',
                severity: 'success'
            });
        } catch (error) {
            console.error('Error unblocking user:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors du déblocage de l\'utilisateur.',
                severity: 'error'
            });
        }
    };

    // Delete conversation
    const handleDeleteConversation = async () => {
        try {
            await axiosInstance.delete(`/conversation/conversations/${activeChat}`);
            setConversations(conversations.filter(c => c.conversationId !== activeChat));
            setActiveChat(null);
            handlePeopleMenuClose();
            setSnackbar({
                open: true,
                message: 'Conversation supprimée.',
                severity: 'success'
            });
        } catch (error) {
            console.error('Error deleting conversation:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors de la suppression de la conversation.',
                severity: 'error'
            });
        }
    };

    // Archive conversation
    const handleArchiveConversation = async () => {
        try {
            await axiosInstance.post('/conversation/conversations/archive', { conversation_id: activeChat });
            const conv = conversations.find(c => c.conversationId === activeChat);
            if (conv) {
                setArchivedConversations([...archivedConversations, conv]);
                setConversations(conversations.filter(c => c.conversationId !== activeChat));
                setActiveChat(null);
                handlePeopleMenuClose();
                setSnackbar({
                    open: true,
                    message: 'Conversation archivée.',
                    severity: 'success'
                });
            }
        } catch (error) {
            console.error('Error archiving conversation:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors de l\'archivage de la conversation.',
                severity: 'error'
            });
        }
    };

    // Unarchive conversation
    const handleUnarchiveConversation = async (convId) => {
        try {
            await axiosInstance.delete(`/conversation/conversations/archive/${convId}`);
            const archivedConv = archivedConversations.find(c => c.conversationId === convId);
            if (archivedConv) {
                setConversations([...conversations, archivedConv]);
                setArchivedConversations(archivedConversations.filter(c => c.conversationId !== convId));
                setSnackbar({
                    open: true,
                    message: 'Conversation désarchivée.',
                    severity: 'success'
                });
            }
        } catch (error) {
            console.error('Error unarchiving conversation:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors du désarchivage de la conversation.',
                severity: 'error'
            });
        }
    };

    // Handle logout
    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        if (connection) {
            connection.stop();
        }
        navigate('/');
        setSnackbar({
            open: true,
            message: 'Déconnexion réussie.',
            severity: 'success'
        });
    };

    // Handle snackbar close
    const handleCloseSnackbar = () => {
        setSnackbar({ ...snackbar, open: false });
    };

    // Scroll to bottom when messages change
    useEffect(() => {
        if (messagesEndRef.current && activeChat) {
            messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages[activeChat], activeChat]);

    // Empty state component for conversations
    const EmptyConversationsState = () => (
        <Box sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            padding: 4,
            textAlign: 'center'
        }}>
            <Chat sx={{
                fontSize: 64,
                color: '#ccc',
                mb: 2
            }} />
            <Typography variant="h6" sx={{ color: '#667781', mb: 1 }}>
                Aucune conversation disponible
            </Typography>
            <Typography variant="body2" sx={{ color: '#999', mb: 3 }}>
                Commencez une nouvelle conversation pour discuter avec vos contacts
            </Typography>
            <Button
                variant="contained"
                onClick={() => setActiveTab('contacts')}
                sx={{
                    borderRadius: '20px',
                    textTransform: 'none',
                    px: 3
                }}
            >
                Démarrer une conversation
            </Button>
        </Box>
    );

    // Empty state component for mobile
    const MobileEmptyState = () => (
        <Box sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            padding: 4,
            textAlign: 'center',
            backgroundColor: 'background.default'
        }}>
            <Chat sx={{
                fontSize: 80,
                color: '#128C7E',
                opacity: 0.3,
                mb: 3
            }} />
            <Typography variant="h6" sx={{ color: '#3B4A54', mb: 2, fontWeight: 300 }}>
                Bienvenue sur E-Tafa
            </Typography>
            <Typography variant="body2" sx={{ color: '#667781', mb: 3 }}>
                Commencez une nouvelle conversation pour discuter avec vos contacts
            </Typography>
            <Button
                variant="contained"
                onClick={() => setActiveTab('contacts')}
                sx={{
                    borderRadius: '20px',
                    textTransform: 'none',
                    px: 4,
                    py: 1
                }}
            >
                Démarrer une discussion
            </Button>
        </Box>
    );

    // Sidebar icons component
    const SidebarIcons = () => {
        const totalUnread = conversations.reduce((sum, conv) => sum + (conv.unreadCount || 0), 0);

        return (
            <Box sx={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: '16px',
                height: '100%'
            }}>
                <Box>
                    {[
                        { tab: 'chats', icon: Chat, badge: totalUnread },
                        { tab: 'contacts', icon: People },
                        { tab: 'archive', icon: Archive }
                    ].map(({ tab, icon: Icon, badge }) => (
                        <IconButton
                            key={tab}
                            sx={{
                                marginBottom: '24px',
                                backgroundColor: activeTab === tab ? '#E0F0E7' : 'transparent',
                                borderRadius: '50%',
                                '&:hover': {
                                    backgroundColor: activeTab === tab ? '#E0F0E7' : '#E5E5E5'
                                }
                            }}
                            onClick={() => {
                                setActiveTab(tab);
                                setDrawerOpen(false);
                            }}
                        >
                            {badge && badge > 0 ? (
                                <Badge badgeContent={badge} color="primary" max={99}>
                                    <Icon sx={{ color: activeTab === tab ? '#128C7E' : '#54656F', fontSize: 26 }} />
                                </Badge>
                            ) : (
                                <Icon sx={{ color: activeTab === tab ? '#128C7E' : '#54656F', fontSize: 26 }} />
                            )}
                        </IconButton>
                    ))}
                </Box>

                <Box sx={{ marginBottom: '16px' }}>
                    <IconButton
                        sx={{
                            backgroundColor: activeTab === 'settings' ? '#E0F0E7' : 'transparent',
                            borderRadius: '50%',
                            '&:hover': {
                                backgroundColor: activeTab === 'settings' ? '#E0F0E7' : '#E5E5E5'
                            }
                        }}
                        onClick={() => {
                            setActiveTab('settings');
                            setDrawerOpen(false);
                        }}
                    >
                        <Settings sx={{ color: activeTab === 'settings' ? '#128C7E' : '#54656F', fontSize: 26 }} />
                    </IconButton>
                </Box>
            </Box>
        );
    };

    // Settings Panel Component
    const SettingsPanel = ({ onClose }) => (
        <Box>
            <List>
                <ListItem>
                    <ListItemText
                        primary="Paramètres"
                        primaryTypographyProps={{ fontWeight: 'bold', fontSize: '1.1rem' }}
                    />
                    {onClose && (
                        <IconButton onClick={onClose}>
                            <Close />
                        </IconButton>
                    )}
                </ListItem>
                <Divider />

                <ListItem>
                    <ListItemText primary="Notification sonore" />
                    <Switch
                        checked={soundEnabled}
                        onChange={(e) => setSoundEnabled(e.target.checked)}
                    />
                </ListItem>
                <ListItem>
                    <ListItemText primary="Vibration" />
                    <Switch
                        checked={vibrationEnabled}
                        onChange={(e) => setVibrationEnabled(e.target.checked)}
                    />
                </ListItem>
                <ListItem>
                    <ListItemText primary="Notifications push" />
                    <Switch
                        checked={notificationEnabled}
                        onChange={(e) => setNotificationEnabled(e.target.checked)}
                    />
                </ListItem>
                <Divider />

                <ListItem>
                    <ListItemText
                        primary="Liste noire"
                        primaryTypographyProps={{ fontWeight: 'bold', fontSize: '1rem' }}
                    />
                </ListItem>
                {blockedUsers.length === 0 ? (
                    <ListItem>
                        <ListItemText secondary="Aucun utilisateur bloqué" />
                    </ListItem>
                ) : (
                    blockedUsers.map((user) => (
                        <ListItem key={user.userId}>
                            <ListItemAvatar>
                                <Avatar sx={{ backgroundColor: 'primary.main' }}>
                                    {user.username[0]}
                                </Avatar>
                            </ListItemAvatar>
                            <ListItemText primary={user.username} />
                            <Button
                                variant="outlined"
                                size="small"
                                onClick={() => handleUnblockUser(user.userId)}
                            >
                                Débloquer
                            </Button>
                        </ListItem>
                    ))
                )}
                <Divider />

                <ListItem button onClick={handleLogout}>
                    <ListItemAvatar>
                        <Avatar sx={{ bgcolor: '#f5f5f5' }}>
                            <Logout sx={{ color: '#f44336' }} />
                        </Avatar>
                    </ListItemAvatar>
                    <ListItemText
                        primary="Se déconnecter"
                        primaryTypographyProps={{ color: '#f44336' }}
                    />
                </ListItem>
            </List>
        </Box>
    );

    // Group Creation Panel
    const GroupCreationPanel = () => (
        <Box sx={{ p: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <IconButton onClick={() => setNewGroupOpen(false)}>
                    <ArrowBack />
                </IconButton>
                <Typography variant="h6" sx={{ ml: 1 }}>Nouveau groupe</Typography>
            </Box>

            <TextField
                fullWidth
                size="small"
                placeholder="Rechercher des utilisateurs..."
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
                InputProps={{
                    startAdornment: (
                        <InputAdornment position="start">
                            <Search sx={{ color: '#667781' }} />
                        </InputAdornment>
                    ),
                    sx: {
                        backgroundColor: '#F0F2F5',
                        borderRadius: '20px',
                        height: '36px',
                        fontSize: '0.9rem',
                        paddingRight: '8px'
                    }
                }}
            />

            <List sx={{ mt: 2 }}>
                {groupUsers.map((user) => (
                    <ListItem
                        key={user.userId}
                        button
                        onClick={() => toggleUserSelection(user)}
                    >
                        <ListItemAvatar>
                            <Avatar sx={{
                                backgroundColor: 'primary.main',
                                width: { xs: '40px', sm: '45px' },
                                height: { xs: '40px', sm: '45px' }
                            }}>
                                {user.username[0]}
                            </Avatar>
                        </ListItemAvatar>
                        <ListItemText
                            primary={user.username}
                            secondary={user.email}
                        />
                        <IconButton>
                            {selectedUsers.find(u => u.userId === user.userId) ? (
                                <CheckCircle color="primary" />
                            ) : (
                                <GroupAdd />
                            )}
                        </IconButton>
                    </ListItem>
                ))}
            </List>

            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                <Button
                    variant="contained"
                    color="primary"
                    disabled={selectedUsers.length === 0}
                    onClick={handleCreateGroup}
                >
                    Créer ({selectedUsers.length})
                </Button>
            </Box>
        </Box>
    );

    // Render different content based on active tab
    const renderTabContent = () => {
        switch (activeTab) {
            case 'contacts':
                return (
                    <Box sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        {filteredUsers.length === 0 ? (
                            <Box sx={{ textAlign: 'center', padding: 4 }}>
                                <People sx={{ fontSize: 48, color: '#ccc', mb: 2 }} />
                                <Typography variant="body1" sx={{ color: '#667781' }}>
                                    Aucun contact trouvé
                                </Typography>
                            </Box>
                        ) : (
                            <List>
                                {filteredUsers.map((user) => (
                                    <ListItem
                                        button
                                        key={user.userId}
                                        onClick={() => startConversation(user)}
                                        sx={{
                                            paddingTop: '8px',
                                            paddingBottom: '8px',
                                            paddingLeft: { xs: '8px', sm: '16px' },
                                            paddingRight: { xs: '8px', sm: '16px' },
                                        }}
                                    >
                                        <ListItemAvatar>
                                            <Badge
                                                overlap="circular"
                                                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                                                badgeContent={<CircleOnline sx={{
                                                    width: { xs: '10px', sm: '12px' },
                                                    height: { xs: '10px', sm: '12px' },
                                                    border: '2px solid white'
                                                }} color="success" />}
                                            >
                                                <Avatar sx={{
                                                    backgroundColor: 'primary.main',
                                                    width: { xs: '40px', sm: '45px' },
                                                    height: { xs: '40px', sm: '45px' }
                                                }}>
                                                    {user.username[0]}
                                                </Avatar>
                                            </Badge>
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={
                                                <Typography sx={{
                                                    fontWeight: 500,
                                                    fontSize: { xs: '0.9rem', sm: '0.95rem' },
                                                    color: '#3B4A54',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {user.username}
                                                </Typography>
                                            }
                                            secondary={
                                                <Typography sx={{
                                                    fontSize: { xs: '0.75rem', sm: '0.8rem' },
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {user.email}
                                                </Typography>
                                            }
                                            sx={{ margin: 0, paddingRight: '8px' }}
                                        />
                                    </ListItem>
                                ))}
                            </List>
                        )}
                    </Box>
                );

            case 'settings':
                return (
                    <Box sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        <SettingsPanel />
                    </Box>
                );

            case 'archive':
                return (
                    <Box sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        {archivedConversations.length === 0 ? (
                            <Box sx={{ textAlign: 'center', padding: 4 }}>
                                <Archive sx={{ fontSize: 48, color: '#ccc', mb: 2 }} />
                                <Typography variant="body1" sx={{ color: '#667781' }}>
                                    Aucune conversation archivée
                                </Typography>
                            </Box>
                        ) : (
                            <List>
                                {archivedConversations.map((conv) => (
                                    <ListItem
                                        button
                                        key={conv.conversationId}
                                        sx={{
                                            paddingTop: '8px',
                                            paddingBottom: '8px',
                                            paddingLeft: { xs: '8px', sm: '16px' },
                                            paddingRight: { xs: '8px', sm: '16px' },
                                        }}
                                    >
                                        <ListItemAvatar>
                                            <Avatar sx={{
                                                backgroundColor: conv.isGroup ? '#25D366' : 'primary.main',
                                                width: { xs: '40px', sm: '45px' },
                                                height: { xs: '40px', sm: '45px' }
                                            }}>
                                                {conv.isGroup ? 'G' : conv.displayName[0]}
                                            </Avatar>
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={
                                                <Typography sx={{
                                                    fontWeight: 500,
                                                    fontSize: { xs: '0.9rem', sm: '0.95rem' },
                                                    color: '#3B4A54',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {conv.displayName}
                                                </Typography>
                                            }
                                            secondary={
                                                <Typography sx={{
                                                    fontSize: { xs: '0.75rem', sm: '0.8rem' },
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {conv.lastMessagePreview || conv.lastMessage}
                                                </Typography>
                                            }
                                            sx={{ margin: 0, paddingRight: '8px' }}
                                        />
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            onClick={() => handleUnarchiveConversation(conv.conversationId)}
                                        >
                                            Désarchiver
                                        </Button>
                                    </ListItem>
                                ))}
                            </List>
                        )}
                    </Box>
                );

            default: // 'chats'
                return (
                    <Box sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        {filteredConversations.length === 0 ? (
                            <EmptyConversationsState />
                        ) : (
                            <List>
                                {filteredConversations.map((conv) => (
                                    <ListItem
                                        button
                                        key={conv.conversationId}
                                        selected={activeChat === conv.conversationId}
                                        onClick={() => {
                                            setActiveChat(conv.conversationId);
                                            markConversationAsRead(conv.conversationId);
                                        }}
                                        sx={{
                                            paddingTop: '8px',
                                            paddingBottom: '8px',
                                            paddingLeft: { xs: '8px', sm: '16px' },
                                            paddingRight: { xs: '8px', sm: '16px' },
                                            borderLeft: activeChat === conv.conversationId ? '3px solid #128C7E' : 'none',
                                            backgroundColor: activeChat === conv.conversationId ? '#F5F5F5' : 'inherit',
                                            paddingLeft: activeChat === conv.conversationId ? '13px' : '16px'
                                        }}
                                    >
                                        <ListItemAvatar>
                                            <Badge
                                                overlap="circular"
                                                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                                                badgeContent={<CircleOnline sx={{
                                                    width: { xs: '10px', sm: '12px' },
                                                    height: { xs: '10px', sm: '12px' },
                                                    border: '2px solid white'
                                                }} color="success" />}
                                            >
                                                <Avatar sx={{
                                                    backgroundColor: conv.isGroup ? '#25D366' : 'primary.main',
                                                    width: { xs: '40px', sm: '45px' },
                                                    height: { xs: '40px', sm: '45px' }
                                                }}>
                                                    {conv.isGroup ? 'G' : conv.displayName[0]}
                                                </Avatar>
                                            </Badge>
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={
                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                    <Typography sx={{
                                                        fontWeight: conv.unreadCount > 0 ? 700 : 500,
                                                        fontSize: { xs: '0.9rem', sm: '0.95rem' },
                                                        color: conv.unreadCount > 0 ? '#000000' : '#3B4A54',
                                                        overflow: 'hidden',
                                                        textOverflow: 'ellipsis',
                                                        whiteSpace: 'nowrap'
                                                    }}>
                                                        {conv.isGroup ? conv.name : conv.displayName}
                                                    </Typography>
                                                    {conv.unreadCount > 0 && (
                                                        <Chip
                                                            label={conv.unreadCount}
                                                            size="small"
                                                            sx={{
                                                                backgroundColor: '#25D366',
                                                                color: 'white',
                                                                fontWeight: 'bold',
                                                                minWidth: '20px',
                                                                height: '20px',
                                                                fontSize: '0.7rem'
                                                            }}
                                                        />
                                                    )}
                                                </Box>
                                            }
                                            secondary={
                                                <Typography sx={{
                                                    fontSize: { xs: '0.75rem', sm: '0.8rem' },
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap',
                                                    fontWeight: conv.unreadCount > 0 ? 600 : 400,
                                                    color: conv.unreadCount > 0 ? '#000000' : '#667781'
                                                }}>
                                                    {conv.lastMessagePreview || conv.lastMessage}
                                                </Typography>
                                            }
                                            sx={{ margin: 0, paddingRight: '8px' }}
                                        />
                                        <Box sx={{
                                            minWidth: { xs: '40px', sm: '50px' },
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'flex-end',
                                            flexShrink: 0
                                        }}>
                                            <Typography variant="caption" sx={{
                                                fontSize: { xs: '0.65rem', sm: '0.75rem' }
                                            }}>
                                                {conv.lastMessageTime ? new Date(conv.lastMessageTime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}
                                            </Typography>
                                        </Box>
                                    </ListItem>
                                ))}
                            </List>
                        )}
                    </Box>
                );
        }
    };

    return (
        <ThemeProvider theme={theme}>
            <Box sx={{
                display: 'flex',
                height: '100vh',
                width: '100%',
                backgroundColor: 'background.default',
                overflowX: 'hidden'
            }}>
                {/* Mobile Drawer for Sidebar */}
                {(isMobile || isTablet) && (
                    <Drawer
                        open={drawerOpen}
                        onClose={() => setDrawerOpen(false)}
                        variant="temporary"
                    >
                        <SidebarIcons />
                    </Drawer>
                )}

                {/* Permanent Sidebar for Desktop */}
                {isLargeScreen && (
                    <Box sx={{
                        width: '70px',
                        flexShrink: 0,
                        backgroundColor: '#F0F2F5',
                        borderRight: '1px solid #E0E0E0'
                    }}>
                        <SidebarIcons />
                    </Box>
                )}

                {/* Conversation List */}
                <Paper sx={{
                    width: {
                        xs: activeChat ? '0' : '100%',
                        sm: activeChat ? '0' : '320px',
                        md: '360px'
                    },
                    display: {
                        xs: activeChat ? 'none' : 'flex',
                        sm: activeChat ? 'none' : 'flex',
                        md: 'flex'
                    },
                    flexDirection: 'column',
                    transition: 'width 0.3s',
                    overflow: 'hidden',
                    flexShrink: 0,
                    borderRight: isLargeScreen ? '1px solid #E0E0E0' : 'none'
                }}>
                    <AppBar position="static">
                        <Toolbar sx={{
                            paddingLeft: { xs: '8px', sm: '16px' },
                            paddingRight: { xs: '8px', sm: '16px' },
                            minHeight: { xs: '48px', sm: '56px' }
                        }}>
                            {(isMobile || isTablet) && (
                                <IconButton onClick={() => setDrawerOpen(true)} sx={{ marginRight: '8px', color: 'text.primary' }}>
                                    <MenuIcon />
                                </IconButton>
                            )}
                            <Avatar sx={{
                                backgroundColor: 'primary.main',
                                marginRight: '16px',
                                width: { xs: '32px', sm: '36px' },
                                height: { xs: '32px', sm: '36px' }
                            }}>
                                <Chat sx={{ color: 'white', fontSize: '20px' }} />
                            </Avatar>
                            <Typography variant="h6" sx={{
                                flexGrow: 1,
                                fontSize: { xs: '1rem', sm: '1.1rem' },
                                color: 'text.primary'
                            }}>
                                E-Tafa
                            </Typography>
                            <IconButton onClick={handleMenuClick}>
                                <MoreVert sx={{ color: 'text.primary' }} />
                            </IconButton>

                            {/* Menu for options */}
                            <Menu
                                anchorEl={anchorEl}
                                open={Boolean(anchorEl)}
                                onClose={handleMenuClose}
                            >
                                <MenuItem onClick={() => { setNewGroupOpen(true); handleMenuClose(); }}>
                                    Nouveau groupe
                                </MenuItem>
                                <Divider />
                                <MenuItem onClick={() => handleSortChange('all')}>
                                    Tous les messages
                                </MenuItem>
                                <MenuItem onClick={() => handleSortChange('unread')}>
                                    Non lus
                                </MenuItem>
                                <MenuItem onClick={() => handleSortChange('groups')}>
                                    Groupes
                                </MenuItem>
                            </Menu>
                        </Toolbar>
                        <Box sx={{
                            padding: { xs: '8px', sm: '16px' },
                            backgroundColor: 'background.paper'
                        }}>
                            <TextField
                                fullWidth
                                size="small"
                                placeholder="Rechercher..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                InputProps={{
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <Search sx={{ color: '#667781' }} />
                                        </InputAdornment>
                                    ),
                                    sx: {
                                        backgroundColor: '#F0F2F5',
                                        borderRadius: '20px',
                                        height: '36px',
                                        fontSize: '0.9rem',
                                        paddingRight: '8px'
                                    }
                                }}
                            />
                        </Box>
                    </AppBar>

                    {newGroupOpen ? (
                        <GroupCreationPanel />
                    ) : (
                        renderTabContent()
                    )}
                </Paper>

                {/* Main Chat Area */}
                <Box sx={{
                    flex: 1,
                    display: {
                        xs: activeChat ? 'flex' : 'none',
                        sm: activeChat ? 'flex' : 'none',
                        md: 'flex'
                    },
                    flexDirection: 'column',
                    backgroundColor: '#ECE5DD',
                    backgroundImage: 'url(https://www.transparenttextures.com/patterns/axiom-pattern.png)',
                    backgroundBlendMode: 'soft-light',
                    width: {
                        xs: activeChat ? '100%' : '0',
                        sm: activeChat ? '100%' : '0',
                        md: '100%'
                    },
                    transition: 'width 0.3s',
                    overflowX: 'hidden'
                }}>
                    {activeChat ? (
                        <>
                            <AppBar position="static">
                                <Toolbar sx={{
                                    paddingLeft: { xs: '8px', sm: '16px' },
                                    paddingRight: { xs: '8px', sm: '16px' },
                                    minHeight: { xs: '48px', sm: '56px' }
                                }}>
                                    {(isMobile || isTablet) && (
                                        <IconButton onClick={() => setActiveChat(null)} sx={{ marginRight: '8px', color: 'text.primary' }}>
                                            <ArrowBack />
                                        </IconButton>
                                    )}
                                    <Avatar sx={{
                                        backgroundColor: 'secondary.main',
                                        marginRight: '16px',
                                        width: { xs: '32px', sm: '36px' },
                                        height: { xs: '32px', sm: '36px' }
                                    }}>
                                        {conversations.find(c => c.conversationId === activeChat)?.name[0]}
                                    </Avatar>
                                    <ListItemText
                                        primary={
                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                                <Typography sx={{
                                                    fontWeight: 600,
                                                    fontSize: { xs: '0.9rem', sm: '0.95rem' },
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap',
                                                    color: 'text.primary'
                                                }}>
                                                    {conversations.find(c => c.conversationId === activeChat)?.displayName}
                                                </Typography>
                                            </Box>
                                        }
                                        secondary={
                                            <Typography sx={{
                                                fontSize: { xs: '0.7rem', sm: '0.75rem' },
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                color: 'text.secondary'
                                            }}>
                                                {conversations.find(c => c.conversationId === activeChat)?.isGroup ?
                                                    `${conversations.find(c => c.conversationId === activeChat)?.participants?.length || 0} membres` :
                                                    'En ligne'}
                                            </Typography>
                                        }
                                        sx={{ flex: '1 1 auto', minWidth: 0 }}
                                    />
                                    <Box sx={{
                                        display: 'flex',
                                        gap: { xs: '4px', sm: '8px' },
                                        flexShrink: 0
                                    }}>
                                        <IconButton size="small" onClick={handlePeopleMenuClick}>
                                            <People sx={{ color: 'text.primary', fontSize: { xs: '20px', sm: '22px' } }} />
                                        </IconButton>
                                        <Popover
                                            open={Boolean(peopleMenuAnchorEl)}
                                            anchorEl={peopleMenuAnchorEl}
                                            onClose={handlePeopleMenuClose}
                                            anchorOrigin={{
                                                vertical: 'bottom',
                                                horizontal: 'right',
                                            }}
                                            transformOrigin={{
                                                vertical: 'top',
                                                horizontal: 'right',
                                            }}
                                            PaperProps={{
                                                sx: {
                                                    borderRadius: '12px',
                                                    boxShadow: '0 8px 32px rgba(0,0,0,0.1)',
                                                    minWidth: 200
                                                }
                                            }}
                                        >
                                            <Box sx={{ p: 1 }}>
                                                {conversations.find(c => c.conversationId === activeChat)?.isGroup && (
                                                    <>
                                                        <MenuItem onClick={handleEditGroupName}>
                                                            <Edit sx={{ mr: 1, color: '#128C7E' }} />
                                                            Modifier le nom du groupe
                                                        </MenuItem>
                                                        <MenuItem onClick={handleShowGroupMembers}>
                                                            <People sx={{ mr: 1, color: '#128C7E' }} />
                                                            Afficher les membres
                                                        </MenuItem>
                                                        <Divider sx={{ my: 1 }} />
                                                    </>
                                                )}
                                                <MenuItem onClick={handleBlockUser}>
                                                    <Block sx={{ mr: 1, color: '#f44336' }} />
                                                    Bloquer l'utilisateur
                                                </MenuItem>
                                                <MenuItem onClick={handleDeleteConversation}>
                                                    <Close sx={{ mr: 1, color: '#f44336' }} />
                                                    Supprimer la conversation
                                                </MenuItem>
                                                <MenuItem onClick={handleArchiveConversation}>
                                                    <Archive sx={{ mr: 1, color: '#128C7E' }} />
                                                    Archiver la conversation
                                                </MenuItem>
                                            </Box>
                                        </Popover>
                                        <Select
                                            value={language}
                                            onChange={(e) => setLanguage(e.target.value)}
                                            size="small"
                                            sx={{
                                                color: 'text.primary',
                                                '.MuiSvgIcon-root': { color: 'text.primary' },
                                                '& .MuiSelect-select': {
                                                    paddingTop: '4px',
                                                    paddingBottom: '4px',
                                                    paddingLeft: '8px',
                                                    paddingRight: '24px',
                                                    fontSize: { xs: '0.8rem', sm: '0.9rem' }
                                                }
                                            }}
                                        >
                                            <MenuItem value="fr">FR</MenuItem>
                                            <MenuItem value="en">EN</MenuItem>
                                            <MenuItem value="es">ES</MenuItem>
                                            <MenuItem value="de">DE</MenuItem>
                                        </Select>
                                        <IconButton
                                            size="small"
                                            onClick={() => setSettingsOpen(true)}
                                        >
                                            <Settings sx={{ color: 'text.primary', fontSize: { xs: '20px', sm: '22px' } }} />
                                        </IconButton>
                                    </Box>
                                </Toolbar>
                            </AppBar>

                            {/* Messages */}
                            <Box sx={{
                                flex: 1,
                                overflowY: 'auto',
                                padding: { xs: '8px', sm: '16px' },
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '4px',
                                '&::-webkit-scrollbar': { width: '6px' },
                                '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' },
                                overflowX: 'hidden'
                            }}>
                                {(messages[activeChat] || []).map((msg, index, array) => {
                                    const isCurrentUser = msg.senderId === currentUser?.userId;
                                    const currentConversation = conversations.find(c => c.conversationId === activeChat);
                                    const isGroup = currentConversation?.isGroup;

                                    const prevMessage = index > 0 ? array[index - 1] : null;
                                    const isSameSenderAsPrevious = prevMessage && prevMessage.senderId === msg.senderId;

                                    return (
                                        <Box
                                            key={msg.messageId}
                                            sx={{
                                                display: 'flex',
                                                justifyContent: isCurrentUser ? 'flex-end' : 'flex-start',
                                                marginBottom: '4px',
                                                maxWidth: { xs: '80%', sm: '70%' },
                                                width: 'fit-content',
                                                flexDirection: 'column',
                                                alignItems: isCurrentUser ? 'flex-end' : 'flex-start'
                                            }}
                                        >
                                            {isGroup && !isCurrentUser && !isSameSenderAsPrevious && (
                                                <Typography
                                                    variant="caption"
                                                    sx={{
                                                        fontSize: '0.75rem',
                                                        color: '#128C7E',
                                                        marginBottom: '2px',
                                                        marginLeft: '8px',
                                                        fontWeight: 600,
                                                        padding: '0 4px'
                                                    }}
                                                >
                                                    {msg.senderUsername}
                                                </Typography>
                                            )}

                                            <Paper sx={{
                                                padding: { xs: '6px 10px', sm: '8px 12px' },
                                                backgroundColor: isCurrentUser ? '#DCF8C6' : 'background.paper',
                                                borderRadius: isCurrentUser ?
                                                    (isSameSenderAsPrevious ? '7.5px 0 7.5px 7.5px' : '7.5px 7.5px 0 7.5px') :
                                                    (isSameSenderAsPrevious ? '0 7.5px 7.5px 7.5px' : '7.5px 7.5px 7.5px 0'),
                                                boxShadow: '0 1px 0.5px rgba(0,0,0,0.13)',
                                                maxWidth: '100%',
                                                wordBreak: 'break-word',
                                                marginTop: isSameSenderAsPrevious ? '1px' : '4px'
                                            }}>
                                                <Typography sx={{
                                                    fontSize: { xs: '0.85rem', sm: '0.9rem' },
                                                    lineHeight: 1.4
                                                }}>
                                                    {msg.content}
                                                </Typography>
                                                <Box sx={{
                                                    display: 'flex',
                                                    justifyContent: 'flex-end',
                                                    marginTop: '4px',
                                                    alignItems: 'center',
                                                    gap: '4px'
                                                }}>
                                                    <Typography variant="caption" sx={{
                                                        fontSize: '0.65rem',
                                                        color: isCurrentUser ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.4)'
                                                    }}>
                                                        {new Date(msg.sentAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                                    </Typography>
                                                    {isCurrentUser && (
                                                        <CheckCircle sx={{
                                                            color: '#3B4A54',
                                                            fontSize: '0.8rem'
                                                        }} />
                                                    )}
                                                </Box>
                                            </Paper>
                                        </Box>
                                    );
                                })}
                                <div ref={messagesEndRef} />
                            </Box>

                            {/* Message Input */}
                            <Paper sx={{
                                padding: { xs: '8px', sm: '16px' },
                                backgroundColor: 'background.paper',
                                borderTop: '1px solid #E0E0E0',
                                overflowX: 'hidden'
                            }}>
                                <Box sx={{
                                    display: 'flex',
                                    gap: { xs: '4px', sm: '8px' },
                                    alignItems: 'center',
                                    backgroundColor: '#F0F2F5',
                                    borderRadius: '20px',
                                    padding: { xs: '4px 8px', sm: '4px 8px' },
                                    maxWidth: '100%'
                                }}>
                                    <IconButton size="small">
                                        <EmojiEmotions sx={{ color: '#54656F', fontSize: { xs: '20px', sm: '22px' } }} />
                                    </IconButton>
                                    <IconButton size="small">
                                        <AttachFile sx={{
                                            color: '#54656F',
                                            transform: 'rotate(45deg)',
                                            fontSize: { xs: '20px', sm: '22px' }
                                        }} />
                                    </IconButton>
                                    <TextField
                                        fullWidth
                                        multiline
                                        maxRows={4}
                                        value={message}
                                        onChange={(e) => setMessage(e.target.value)}
                                        placeholder="Écrire un message..."
                                        variant="standard"
                                        InputProps={{
                                            disableUnderline: true,
                                            sx: {
                                                fontSize: { xs: '0.85rem', sm: '0.9rem' },
                                                padding: '4px',
                                                paddingRight: '8px'
                                            }
                                        }}
                                        onKeyPress={(e) => {
                                            if (e.key === 'Enter' && !e.shiftKey) {
                                                e.preventDefault();
                                                handleSend();
                                            }
                                        }}
                                        sx={{ flex: '1 1 auto' }}
                                    />
                                    <IconButton
                                        color="primary"
                                        onClick={handleSend}
                                        disabled={!message.trim() || !connection || !isConnected}
                                        sx={{
                                            backgroundColor: 'primary.main',
                                            color: 'white',
                                            '&:hover': { backgroundColor: '#0C7D6F' },
                                            width: { xs: '32px', sm: '36px' },
                                            height: { xs: '32px', sm: '36px' }
                                        }}
                                    >
                                        <Send sx={{ fontSize: { xs: '18px', sm: '20px' } }} />
                                    </IconButton>
                                </Box>
                            </Paper>
                        </>
                    ) : (
                        // Empty state for large screens when no chat is selected
                        <Box sx={{
                            flex: 1,
                            display: { xs: 'none', sm: 'none', md: 'flex' },
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '100%',
                            overflowX: 'hidden'
                        }}>
                            <Box sx={{
                                textAlign: 'center',
                                padding: { xs: '16px', sm: '32px' }
                            }}>
                                <Box sx={{
                                    width: { xs: '120px', sm: '150px', md: '200px' },
                                    height: { xs: '120px', sm: '150px', md: '200px' },
                                    borderRadius: '50%',
                                    backgroundColor: '#E0F0E7',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    marginLeft: 'auto',
                                    marginRight: 'auto',
                                    marginBottom: '24px'
                                }}>
                                    <Chat sx={{
                                        color: '#128C7E',
                                        fontSize: { xs: '50px', sm: '60px', md: '80px' },
                                        opacity: 0.3
                                    }} />
                                </Box>
                                <Typography variant="h6" sx={{
                                    color: '#3B4A54',
                                    fontWeight: 300,
                                    marginBottom: '8px',
                                    fontSize: { xs: '1.1rem', sm: '1.2rem', md: '1.5rem' }
                                }}>
                                    Bienvenue sur E-Tafa
                                </Typography>
                                <Typography variant="body1" sx={{
                                    color: '#667781',
                                    maxWidth: { xs: '300px', sm: '400px' },
                                    marginBottom: '24px',
                                    fontSize: { xs: '0.85rem', sm: '0.9rem', md: '1rem' },
                                    marginLeft: 'auto',
                                    marginRight: 'auto'
                                }}>
                                    Sélectionnez une conversation pour commencer à discuter
                                </Typography>
                                <Button
                                    variant="contained"
                                    sx={{
                                        borderRadius: '20px',
                                        paddingLeft: { xs: '24px', sm: '32px' },
                                        paddingRight: { xs: '24px', sm: '32px' },
                                        paddingTop: '8px',
                                        paddingBottom: '8px',
                                        textTransform: 'none',
                                        fontSize: { xs: '0.85rem', sm: '0.9rem', md: '1rem' }
                                    }}
                                    onClick={() => setActiveTab('contacts')}
                                >
                                    Démarrer une discussion
                                </Button>
                            </Box>
                        </Box>
                    )}
                </Box>

                {/* Mobile empty state when no conversations */}
                {(isMobile || isTablet) && !activeChat && filteredConversations.length === 0 && activeTab === 'chats' && (
                    <MobileEmptyState />
                )}
            </Box>

            {/* Settings Drawer */}
            <Drawer
                anchor="right"
                open={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                sx={{
                    '& .MuiDrawer-paper': {
                        width: isMobile ? '100%' : 320,
                        backgroundColor: 'background.paper'
                    }
                }}
            >
                <SettingsPanel onClose={() => setSettingsOpen(false)} />
            </Drawer>

            {/* Snackbar for notifications */}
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

            {/* Modal pour les membres du groupe */}
            <GroupMembersModal
                open={groupMembersModalOpen}
                onClose={() => setGroupMembersModalOpen(false)}
                conversationId={activeChat}
                currentUser={currentUser}
                onContactMember={handleContactMember}
                onRemoveMember={handleRemoveMember}
            />

            {/* Modal pour le changement de nom */}
            <GroupNameModal
                open={groupNameModalOpen}
                onClose={() => setGroupNameModalOpen(false)}
                currentName={newGroupName}
                onSave={(newName) => updateGroupName(activeChat, newName)}
            />
        </ThemeProvider>
    );
};

export default ChatPage;

