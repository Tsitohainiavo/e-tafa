/* eslint-disable no-dupe-keys */
/* eslint-disable no-unused-vars */
import React, { useState, useEffect, useRef } from 'react';
import {
    AppBar, Toolbar, IconButton, TextField,
    List, ListItem, ListItemAvatar, Avatar,
    ListItemText, Badge, Box, Button,
    Select, MenuItem, InputAdornment, Paper,
    useMediaQuery, ThemeProvider, createTheme,
    Typography, Drawer, useTheme, Divider,
    Switch, FormControlLabel, Menu, Popover,
    Snackbar, Alert
} from '@mui/material';
import {
    Search, Send, Language, ArrowBack,
    Circle as CircleOnline, CheckCircle,
    Chat, People, Settings,
    MoreVert, EmojiEmotions, AttachFile,
    Menu as MenuIcon, Logout, Close, GroupAdd,
    Archive, Block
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
    const [activeChat, setActiveChat] = useState(null);
    const [message, setMessage] = useState('');
    const [language, setLanguage] = useState('fr');
    const [search, setSearch] = useState('');
    const [activeTab, setActiveTab] = useState('chats');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [vibrationEnabled, setVibrationEnabled] = useState(true);
    const [notificationEnabled, setNotificationEnabled] = useState(true);
    const [anchorEl, setAnchorEl] = useState(null);
    const [sortOption, setSortOption] = useState('all');
    const [newGroupOpen, setNewGroupOpen] = useState(false);
    const [groupSearch, setGroupSearch] = useState('');
    const [selectedUsers, setSelectedUsers] = useState([]);
    const [peopleMenuAnchorEl, setPeopleMenuAnchorEl] = useState(null);
    const [blockedUsers, setBlockedUsers] = useState([]);
    const [archivedConversations, setArchivedConversations] = useState([]);
    const [conversations, setConversations] = useState([]);
    const [users, setUsers] = useState([]);
    const [messages, setMessages] = useState({});
    const [currentUser, setCurrentUser] = useState(null);
    const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'info' });
    const websocketRef = useRef(null);

    const muiTheme = useTheme();
    const isMobile = useMediaQuery(muiTheme.breakpoints.down('sm'));
    const isTablet = useMediaQuery(muiTheme.breakpoints.between('sm', 'md'));
    const isLargeScreen = useMediaQuery(muiTheme.breakpoints.up('md'));

    const API_BASE_URL = "http://localhost:8000";

    // Axios instance with token
    const axiosInstance = axios.create({
        baseURL: API_BASE_URL,
        headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`
        }
    });

    // Fetch initial data
    useEffect(() => {
        const user = JSON.parse(localStorage.getItem('user'));
        if (!user || !localStorage.getItem('token')) {
            navigate('/');
            return;
        }
        setCurrentUser(user);

        // Fetch conversations
        const fetchConversations = async () => {
            try {
                const response = await axiosInstance.get('/conversations');
                setConversations(response.data);
            } catch (error) {
                console.error('Error fetching conversations:', error);
                if (error.response?.status === 401) {
                    setSnackbar({
                        open: true,
                        message: 'Session expirée. Veuillez vous reconnecter.',
                        severity: 'error'
                    });
                    localStorage.removeItem('token');
                    localStorage.removeItem('user');
                    navigate('/');
                }
            }
        };

        // Fetch users
        const fetchUsers = async () => {
            try {
                const response = await axiosInstance.get('/conversations/users');
                setUsers(response.data);
            } catch (error) {
                console.error('Error fetching users:', error);
            }
        };

        // Fetch blocked users
        const fetchBlockedUsers = async () => {
            try {
                const response = await axiosInstance.get('/conversations/blocked');
                setBlockedUsers(response.data);
            } catch (error) {
                console.error('Error fetching blocked users:', error);
            }
        };

        // Fetch archived conversations
        const fetchArchivedConversations = async () => {
            try {
                const response = await axiosInstance.get('/conversations/archived');
                setArchivedConversations(response.data);
            } catch (error) {
                console.error('Error fetching archived conversations:', error);
            }
        };

        fetchConversations();
        fetchUsers();
        fetchBlockedUsers();
        fetchArchivedConversations();

        return () => {
            if (websocketRef.current) {
                websocketRef.current.close();
            }
        };
    }, [navigate]);

    // Fetch messages and setup WebSocket when activeChat changes
    useEffect(() => {
        if (!activeChat) return;

        const fetchMessages = async () => {
            try {
                const response = await axiosInstance.get(`/conversations/${activeChat}/messages`);
                setMessages(prev => ({ ...prev, [activeChat]: response.data }));
            } catch (error) {
                console.error('Error fetching messages:', error);
                setSnackbar({
                    open: true,
                    message: 'Erreur lors du chargement des messages.',
                    severity: 'error'
                });
            }
        };

        fetchMessages();

        // Setup WebSocket
        const token = localStorage.getItem('token');
        websocketRef.current = new WebSocket(`ws://localhost:8000/ws/${activeChat}?token=${token}`);

        websocketRef.current.onopen = () => {
            console.log('WebSocket connected');
        };

        websocketRef.current.onmessage = (event) => {
            const message = JSON.parse(event.data);
            setMessages(prev => ({
                ...prev,
                [activeChat]: [...(prev[activeChat] || []), message]
            }));
            setConversations(prev =>
                prev.map(conv =>
                    conv.conversation_id === message.conversation_id
                        ? { ...conv, last_message: message.content, last_message_time: message.sent_at }
                        : conv
                )
            );
        };

        websocketRef.current.onerror = (error) => {
            console.error('WebSocket error:', error);
            setSnackbar({
                open: true,
                message: 'Erreur de connexion WebSocket.',
                severity: 'error'
            });
        };

        websocketRef.current.onclose = () => {
            console.log('WebSocket closed');
        };

        return () => {
            if (websocketRef.current) {
                websocketRef.current.close();
            }
        };
    }, [activeChat]);

    // Handle menu open/close
    const handleMenuClick = (event) => {
        setAnchorEl(event.currentTarget);
    };

    const handleMenuClose = () => {
        setAnchorEl(null);
    };

    // Handle people menu open/close
    const handlePeopleMenuClick = (event) => {
        setPeopleMenuAnchorEl(event.currentTarget);
    };

    const handlePeopleMenuClose = () => {
        setPeopleMenuAnchorEl(null);
    };

    // Sort conversations
    const handleSortChange = (option) => {
        setSortOption(option);
        handleMenuClose();
    };

    // Filter conversations based on sort option
    const getFilteredConversations = () => {
        let filtered = [...conversations];

        switch (sortOption) {
            case 'unread':
                return filtered.filter(conv => conv.unread_count > 0);
            case 'groups':
                return filtered.filter(conv => conv.is_group);
            default:
                return filtered;
        }
    };

    // Search functionality
    const filteredConversations = getFilteredConversations().filter(conv =>
        conv.name.toLowerCase().includes(search.toLowerCase()) ||
        (conv.last_message && conv.last_message.toLowerCase().includes(search.toLowerCase()))
    );

    const filteredUsers = users.filter(user =>
        user.username.toLowerCase().includes(search.toLowerCase()) ||
        user.email.toLowerCase().includes(search.toLowerCase())
    );

    // Send message
    const handleSend = async () => {
        if (message.trim() === '' || !websocketRef.current) return;

        try {
            await websocketRef.current.send(JSON.stringify({ content: message }));
            setMessage('');
        } catch (error) {
            console.error('Error sending message:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors de l\'envoi du message.',
                severity: 'error'
            });
        }
    };

    // Create new group
    const handleCreateGroup = async () => {
        if (selectedUsers.length === 0) return;

        try {
            const groupName = selectedUsers.map(user => user.username.split(' ')[0]).join(', ');
            const response = await axiosInstance.post('/conversations', {
                name: groupName,
                is_group: true,
                participant_ids: selectedUsers.map(user => user.user_id)
            });
            setConversations([response.data, ...conversations]);
            setSelectedUsers([]);
            setGroupSearch('');
            setNewGroupOpen(false);
            setSnackbar({
                open: true,
                message: 'Groupe créé avec succès.',
                severity: 'success'
            });
        } catch (error) {
            console.error('Error creating group:', error);
            setSnackbar({
                open: true,
                message: 'Erreur lors de la création du groupe.',
                severity: 'error'
            });
        }
    };

    // Toggle user selection for new group
    const toggleUserSelection = (user) => {
        setSelectedUsers(prev =>
            prev.find(u => u.user_id === user.user_id)
                ? prev.filter(u => u.user_id !== user.user_id)
                : [...prev, user]
        );
    };

    // Filter users for group creation
    const groupUsers = users.filter(user =>
        user.username.toLowerCase().includes(groupSearch.toLowerCase()) ||
        user.email.toLowerCase().includes(groupSearch.toLowerCase())
    );

    // Block user
    const handleBlockUser = async () => {
        try {
            const conv = conversations.find(c => c.conversation_id === activeChat);
            if (!conv) return;

            // Assuming a private conversation has exactly one other participant
            const response = await axiosInstance.get(`/conversations/${activeChat}/participants`);
            const otherUserId = response.data.find(id => id !== currentUser.user_id);
            if (!otherUserId) return;

            await axiosInstance.post('/conversations/block', { blocked_user_id: otherUserId });
            const blockedUser = users.find(u => u.user_id === otherUserId);
            setBlockedUsers([...blockedUsers, { user_id: otherUserId, username: blockedUser?.username || conv.name }]);
            setConversations(conversations.filter(c => c.conversation_id !== activeChat));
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
            await axiosInstance.delete(`/conversations/block/${userId}`);
            const blockedUser = blockedUsers.find(u => u.user_id === userId);
            setBlockedUsers(blockedUsers.filter(u => u.user_id !== userId));
            if (blockedUser) {
                const response = await axiosInstance.post('/conversations', {
                    participant_ids: [userId],
                    is_group: false
                });
                setConversations([...conversations, response.data]);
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
            await axiosInstance.delete(`/conversations/${activeChat}`);
            setConversations(conversations.filter(c => c.conversation_id !== activeChat));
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
            await axiosInstance.post('/conversations/archive', { conversation_id: activeChat });
            const conv = conversations.find(c => c.conversation_id === activeChat);
            if (conv) {
                setArchivedConversations([...archivedConversations, conv]);
                setConversations(conversations.filter(c => c.conversation_id !== activeChat));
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
            await axiosInstance.delete(`/conversations/archive/${convId}`);
            const archivedConv = archivedConversations.find(c => c.conversation_id === convId);
            if (archivedConv) {
                setConversations([...conversations, archivedConv]);
                setArchivedConversations(archivedConversations.filter(c => c.conversation_id !== convId));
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
        if (websocketRef.current) {
            websocketRef.current.close();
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

    // Sidebar icons component
    const SidebarIcons = () => (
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
                    { tab: 'chats', icon: Chat, badge: conversations.filter(c => c.unread_count > 0).length },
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
                        {badge ? (
                            <Badge badgeContent={badge} color="primary">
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
                        <ListItem key={user.user_id}>
                            <ListItemAvatar>
                                <Avatar sx={{ backgroundColor: 'primary.main' }}>
                                    {user.username[0]}
                                </Avatar>
                            </ListItemAvatar>
                            <ListItemText primary={user.username} />
                            <Button
                                variant="outlined"
                                size="small"
                                onClick={() => handleUnblockUser(user.user_id)}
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
                        key={user.user_id}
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
                            {selectedUsers.find(u => u.user_id === user.user_id) ? (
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
                    <List sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        {filteredUsers.map((user) => (
                            <ListItem
                                button
                                key={user.user_id}
                                onClick={async () => {
                                    try {
                                        const response = await axiosInstance.post('/conversations', {
                                            participant_ids: [user.user_id],
                                            is_group: false
                                        });
                                        setConversations(prev => {
                                            if (!prev.find(c => c.conversation_id === response.data.conversation_id)) {
                                                return [response.data, ...prev];
                                            }
                                            return prev;
                                        });
                                        setActiveChat(response.data.conversation_id);
                                        setActiveTab('chats');
                                    } catch (error) {
                                        console.error('Error starting conversation:', error);
                                    }
                                }}
                                sx={{
                                    paddingTop: '8px',
                                    paddingBottom: '8px',
                                    paddingLeft: { xs: '8px', sm: '16px' },
                                    paddingRight: { xs: '8px', sm: '16px' },
                                    borderLeft: activeChat === user.user_id ? '3px solid #128C7E' : 'none',
                                    backgroundColor: activeChat === user.user_id ? '#F5F5F5' : 'inherit',
                                    paddingLeft: activeChat === user.user_id ? '13px' : '16px'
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
                    <List sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        {archivedConversations.length === 0 ? (
                            <ListItem>
                                <ListItemText secondary="Aucune conversation archivée" />
                            </ListItem>
                        ) : (
                            archivedConversations.map((conv) => (
                                <ListItem
                                    button
                                    key={conv.conversation_id}
                                    sx={{
                                        paddingTop: '8px',
                                        paddingBottom: '8px',
                                        paddingLeft: { xs: '8px', sm: '16px' },
                                        paddingRight: { xs: '8px', sm: '16px' },
                                    }}
                                >
                                    <ListItemAvatar>
                                        <Avatar sx={{
                                            backgroundColor: conv.is_group ? '#25D366' : 'primary.main',
                                            width: { xs: '40px', sm: '45px' },
                                            height: { xs: '40px', sm: '45px' }
                                        }}>
                                            {conv.is_group ? 'G' : conv.name[0]}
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
                                                {conv.name}
                                            </Typography>
                                        }
                                        secondary={
                                            <Typography sx={{
                                                fontSize: { xs: '0.75rem', sm: '0.8rem' },
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap'
                                            }}>
                                                {conv.last_message}
                                            </Typography>
                                        }
                                        sx={{ margin: 0, paddingRight: '8px' }}
                                    />
                                    <Button
                                        variant="outlined"
                                        size="small"
                                        onClick={() => handleUnarchiveConversation(conv.conversation_id)}
                                    >
                                        Désarchiver
                                    </Button>
                                </ListItem>
                            ))
                        )}
                    </List>
                );

            default: // 'chats'
                return (
                    <List sx={{
                        overflowY: 'auto',
                        flex: 1,
                        backgroundColor: 'background.paper',
                        '&::-webkit-scrollbar': { width: '6px' },
                        '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' }
                    }}>
                        {filteredConversations.map((conv) => (
                            <ListItem
                                button
                                key={conv.conversation_id}
                                selected={activeChat === conv.conversation_id}
                                onClick={() => setActiveChat(conv.conversation_id)}
                                sx={{
                                    paddingTop: '8px',
                                    paddingBottom: '8px',
                                    paddingLeft: { xs: '8px', sm: '16px' },
                                    paddingRight: { xs: '8px', sm: '16px' },
                                    borderLeft: activeChat === conv.conversation_id ? '3px solid #128C7E' : 'none',
                                    backgroundColor: activeChat === conv.conversation_id ? '#F5F5F5' : 'inherit',
                                    paddingLeft: activeChat === conv.conversation_id ? '13px' : '16px'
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
                                            backgroundColor: conv.is_group ? '#25D366' : 'primary.main',
                                            width: { xs: '40px', sm: '45px' },
                                            height: { xs: '40px', sm: '45px' }
                                        }}>
                                            {conv.is_group ? 'G' : conv.name[0]}
                                        </Avatar>
                                    </Badge>
                                </ListItemAvatar>
                                <ListItemText
                                    primary={
                                        <Typography sx={{
                                            fontWeight: 500,
                                            fontSize: { xs: '0.9rem', sm: '0.95rem' },
                                            color: conv.unread_count > 0 ? '#000000' : '#3B4A54',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap'
                                        }}>
                                            {conv.name}
                                        </Typography>
                                    }
                                    secondary={
                                        <Typography sx={{
                                            fontSize: { xs: '0.75rem', sm: '0.8rem' },
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap'
                                        }}>
                                            {conv.last_message}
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
                                        {conv.last_message_time ? new Date(conv.last_message_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}
                                    </Typography>
                                    {conv.unread_count > 0 && (
                                        <Badge
                                            badgeContent={conv.unread_count}
                                            sx={{
                                                marginTop: '4px',
                                                '& .MuiBadge-badge': { backgroundColor: '#25D366' }
                                            }}
                                        />
                                    )}
                                </Box>
                            </ListItem>
                        ))}
                    </List>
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
                                        {conversations.find(c => c.conversation_id === activeChat)?.name[0] || users.find(u => u.user_id === activeChat)?.username[0]}
                                    </Avatar>
                                    <ListItemText
                                        primary={
                                            <Typography sx={{
                                                fontWeight: 600,
                                                fontSize: { xs: '0.9rem', sm: '0.95rem' },
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                color: 'text.primary'
                                            }}>
                                                {conversations.find(c => c.conversation_id === activeChat)?.name || users.find(u => u.user_id === activeChat)?.username}
                                            </Typography>
                                        }
                                        secondary={
                                            <Typography sx={{
                                                fontSize: { xs: '0.7rem', sm: '0.75rem' },
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                color: 'text.secondary'
                                            }}>
                                                En ligne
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
                                        >
                                            <Box sx={{ p: 1 }}>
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
                                gap: '8px',
                                '&::-webkit-scrollbar': { width: '6px' },
                                '&::-webkit-scrollbar-thumb': { backgroundColor: '#C5C5C5', borderRadius: '3px' },
                                overflowX: 'hidden'
                            }}>
                                {(messages[activeChat] || []).map((msg) => (
                                    <Box
                                        key={msg.message_id}
                                        sx={{
                                            display: 'flex',
                                            justifyContent: msg.sender_id === currentUser.user_id ? 'flex-end' : 'flex-start',
                                            marginBottom: '8px',
                                            maxWidth: { xs: '80%', sm: '70%' },
                                            width: 'fit-content'
                                        }}
                                    >
                                        <Paper sx={{
                                            padding: { xs: '6px 10px', sm: '8px 12px' },
                                            backgroundColor: msg.sender_id === currentUser.user_id ? '#DCF8C6' : 'background.paper',
                                            borderRadius: msg.sender_id === currentUser.user_id ? '7.5px 0 7.5px 7.5px' : '0 7.5px 7.5px 7.5px',
                                            boxShadow: '0 1px 0.5px rgba(0,0,0,0.13)',
                                            maxWidth: '100%',
                                            wordBreak: 'break-word',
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
                                                alignItems: 'center'
                                            }}>
                                                <Typography variant="caption" sx={{
                                                    fontSize: { xs: '0.65rem', sm: '0.7rem' }
                                                }}>
                                                    {new Date(msg.sent_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                                </Typography>
                                                {msg.sender_id === currentUser.user_id && (
                                                    <CheckCircle sx={{
                                                        marginLeft: '4px',
                                                        color: '#3B4A54',
                                                        fontSize: { xs: '0.8rem', sm: '0.9rem' }
                                                    }} />
                                                )}
                                            </Box>
                                        </Paper>
                                    </Box>
                                ))}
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
                                        onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                                        sx={{ flex: '1 1 auto' }}
                                    />
                                    <IconButton
                                        color="primary"
                                        onClick={handleSend}
                                        disabled={!message.trim()}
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
        </ThemeProvider>
    );
};

export default ChatPage;