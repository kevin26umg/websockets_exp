import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MessageBubble from './components/MessageBubble'
import { io } from 'socket.io-client'

const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:4009'
const apiBase = serverUrl.replace(/\/$/, '')

const formatTime = (timestamp) => {
  const date = new Date(timestamp)
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

const loadStoredAuth = () => {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem('messengerAuth')
    if (!raw) return null

    const parsed = JSON.parse(raw)
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.user &&
      typeof parsed.user.id === 'string' &&
      typeof parsed.user.name === 'string'
    ) {
      return parsed
    }
  } catch {
    // ignore malformed cache
  }

  return null
}

// Agregar antes de la funciÃ³n App
const getHashColor = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const colors = [
    ['bg-blue-100', 'text-blue-600'],
    ['bg-green-100', 'text-green-600'],
    ['bg-purple-100', 'text-purple-600'],
    ['bg-yellow-100', 'text-yellow-600'],
    ['bg-pink-100', 'text-pink-600'],
    ['bg-indigo-100', 'text-indigo-600'],
    ['bg-red-100', 'text-red-600'],
    ['bg-orange-100', 'text-orange-600'],
  ];
  return colors[Math.abs(hash) % colors.length];
};

// Actualizar la función shouldScrollToBottom
const shouldScrollToBottom = (container) => {
  if (!container) return false;
  // Consideramos que está cerca del fondo si está a menos de 100px del final
  const distanceToBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
  return distanceToBottom < 100;
};

function App() {
  // AÃ±adir nuevos estados
  const [selectedChat, setSelectedChat] = useState('general')
  const [privateMessages, setPrivateMessages] = useState({})
  const [unreadCounts, setUnreadCounts] = useState({})
  const [typingUsers, setTypingUsers] = useState({})
  const typingTimeoutRef = useRef({})

  const [messages, setMessages] = useState([])
  const [users, setUsers] = useState([])
  const [draft, setDraft] = useState('')
  const [connectionStatus, setConnectionStatus] = useState('disconnected')
  const [socketError, setSocketError] = useState('')

  const [auth, setAuth] = useState(() => loadStoredAuth())
  const [authMode, setAuthMode] = useState('login')
  const [authForm, setAuthForm] = useState({ name: '', password: '' })
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState('')

  const [showSidebar, setShowSidebar] = useState(false);
  const [showMobileList, setShowMobileList] = useState(true);

  const socketRef = useRef(null)
  const messageListRef = useRef(null)
  const textareaRef = useRef(null)
  const chatPanelRef = useRef(null)
  const authRef = useRef(auth)
  const hasInitialScrollRef = useRef(false)
  const selectedChatRef = useRef(selectedChat)

  useEffect(() => {
    authRef.current = auth

    if (typeof window === 'undefined') return

    if (auth) {
      window.localStorage.setItem('messengerAuth', JSON.stringify(auth))
    } else {
      window.localStorage.removeItem('messengerAuth')
    }
  }, [auth])

  const fetchUsers = useCallback(async () => {
    const token = authRef.current?.token
    if (!token) return

    try {
      const response = await fetch(`${apiBase}/users`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.status === 401) {
        setAuth(null)
        setAuthError('Sesion expirada, inicia sesion de nuevo.')
        return
      }

      if (!response.ok) throw new Error('No se pudo obtener la lista.')

      const data = await response.json()
      if (Array.isArray(data)) {
        setUsers(data)
      }
    } catch (error) {
      console.error('Error fetching users', error)
    }
  }, [apiBase])

  useEffect(() => {
    const socket = io(serverUrl, { autoConnect: false })
    socketRef.current = socket

    socket.on('connect', () => {
      setConnectionStatus('connected')
      setSocketError('')
      fetchUsers()
      socket.emit('private:history:request')
    })

    socket.on('disconnect', () => {
      setConnectionStatus('disconnected')
    })

    socket.on('connect_error', (error) => {
      setConnectionStatus('error')
      const message =
        error?.message || 'No se pudo conectar con el servidor.'
      setSocketError(message)

      if (message.toLowerCase().includes('no autorizado')) {
        setAuth(null)
        setAuthError('Sesion no valida, inicia sesion nuevamente.')
      }
    })

    socket.on('chat:history', (history) => {
      if (Array.isArray(history)) {
        setMessages(history)
      }
    })

    // Modificar el handler de mensajes del chat general
    socket.on('chat:message', (incoming) => {
      if (!incoming || typeof incoming !== 'object') return;
      const container = messageListRef.current;
      const wasNearBottom = container ? shouldScrollToBottom(container) : false;
      
      setMessages((current) => {
        const newMessages = [...current, incoming];
        
        if (wasNearBottom && container) {
          setTimeout(() => {
            container.scrollTop = container.scrollHeight;
          }, 0);
        }
        
        return newMessages;
      });
    });

    socket.on('users:update', (list) => {
      if (!Array.isArray(list)) return
      setUsers(list)
    })

    socket.on('user:error', (payload) => {
      setSocketError(payload?.message ?? 'No se pudo asociar el usuario.')
    })

    // AÃ±adir nuevos eventos para mensajes privados
    socket.on('private:message', (message) => {
      if (!message || typeof message !== 'object') return;
      const container = messageListRef.current;
      const currentUserId = authRef.current?.user?.id;
      const activeChatId = selectedChatRef.current;
      const wasNearBottom = container ? shouldScrollToBottom(container) : false;
      
      setPrivateMessages((prev) => {
        const chatId =
          message.senderId === currentUserId
            ? message.recipientId
            : message.senderId;
        const existingMessages = prev[chatId] || [];
        const nextMessages = {
          ...prev,
          [chatId]: [...existingMessages, message],
        };
        
        if (wasNearBottom && activeChatId === chatId && container) {
          setTimeout(() => {
            container.scrollTop = container.scrollHeight;
          }, 0);
        }
        
        return nextMessages;
      });
      if (message.recipientId === currentUserId && activeChatId !== message.senderId) {
        setUnreadCounts(prev => ({
          ...prev,
          [message.senderId]: (prev[message.senderId] || 0) + 1
        }));
      }
    });

    // Actualizar el evento de historial privado
    socket.on('private:history', (history) => {
      if (!Array.isArray(history)) return;

      const currentUserId = authRef.current?.user?.id;

      setPrivateMessages(() => {
        const messages = {};
        history.forEach((msg) => {
          const chatId =
            msg.senderId === currentUserId
              ? msg.recipientId
              : msg.senderId;
          if (!messages[chatId]) messages[chatId] = [];
          messages[chatId].push(msg);
        });
        return messages;
      });
    });

    socket.on('user:typing', ({ userId, isTyping }) => {
      setTypingUsers((prev) => ({
        ...prev,
        [userId]: isTyping,
      }))
    })

    return () => {
      socket.removeAllListeners()
      socket.close()
    }
  }, [fetchUsers])

  useEffect(() => {
    const socket = socketRef.current
    if (!socket) return

    if (auth && auth.token) {
      if (socket.connected) {
        socket.disconnect()
      }

      socket.auth = { token: auth.token }
      setConnectionStatus('connecting')
      socket.connect()
    } else {
      if (socket.connected) {
        socket.disconnect()
      }

      socket.auth = {}
      setUsers([])
      setMessages([])
    }
  }, [auth])

  useEffect(() => {
    if (!auth?.user) return
    const panel = chatPanelRef.current
    if (!panel) return
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [auth?.user])

  useEffect(() => {
    if (auth?.token) {
      fetchUsers()
    }
  }, [auth, fetchUsers])

  // Mover la selecciÃ³n de mensajes aquÃ­, antes de los efectos
  const currentMessages = selectedChat === 'general' 
    ? messages 
    : privateMessages[selectedChat] || [];

  const sortedUsers = useMemo(() => {
    const currentUserId = auth?.user?.id || null

    const lastByUser = new Map()
    Object.entries(privateMessages).forEach(([chatId, chatMessages]) => {
      if (!Array.isArray(chatMessages) || chatMessages.length === 0) return
      const latestTimestamp = chatMessages.reduce((latest, msg) => {
        const value = msg?.timestamp ? new Date(msg.timestamp).getTime() : 0
        return value > latest ? value : latest
      }, 0)
      lastByUser.set(chatId, latestTimestamp)
    })

    return users
      .filter((user) => user.id !== currentUserId)
      .map((user) => ({
        ...user,
        lastMessageAt: lastByUser.get(user.id) || 0,
      }))
      .sort((a, b) => {
        if (b.lastMessageAt !== a.lastMessageAt) {
          return b.lastMessageAt - a.lastMessageAt
        }
        const aOnline = a.status === 'online'
        const bOnline = b.status === 'online'
        if (aOnline !== bOnline) {
          return bOnline ? 1 : -1
        }
        return a.name.localeCompare(b.name)
      })
  }, [users, privateMessages, auth?.user?.id])

  useEffect(() => {
    hasInitialScrollRef.current = false
  }, [selectedChat])

  useEffect(() => {
    selectedChatRef.current = selectedChat
  }, [selectedChat])

  useEffect(() => {
    if (!showMobileList) {
      hasInitialScrollRef.current = false
    }
  }, [showMobileList])

  useEffect(() => {
    const container = messageListRef.current;
    if (!container) return;
    if (container.offsetParent === null) return;
    const hasMessages = currentMessages.length > 0;
    const isInitialScroll = hasMessages && !hasInitialScrollRef.current;
    
    // Solo hacer scroll si es inicial o si el usuario está cerca del fondo
    if (isInitialScroll) {
      // Scroll instantáneo en carga inicial
      setTimeout(() => {
        container.scrollTop = container.scrollHeight;
      }, 0);
      hasInitialScrollRef.current = true;
    }
  }, [currentMessages.length, selectedChat, showMobileList]);

  const handleAuthSubmit = async (event) => {
    event.preventDefault()
    if (authLoading) return

    const trimmedName = authForm.name.trim()
    const password = authForm.password

    if (!trimmedName || !password) {
      setAuthError('Ingresa nombre y contrasena.')
      return
    }

    setAuthError('')
    setSocketError('')
    setAuthLoading(true) // AquÃ­ faltaba el parÃ©ntesis de cierre

    const endpoint =
      authMode === 'register' ? '/auth/register' : '/auth/login'

    try {
      const response = await fetch(`${apiBase}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName, password }),
      })

      const payload = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          typeof payload?.message === 'string'
            ? payload.message
            : 'No se pudo completar la operacion.',
        )
      }

      if (
        !payload ||
        typeof payload.token !== 'string' ||
        !payload.user ||
        typeof payload.user.id !== 'string'
      ) {
        throw new Error('Respuesta inesperada del servidor.')
      }

      setAuth({
        token: payload.token,
        user: {
          id: payload.user.id,
          name: payload.user.name,
        },
      })
      setAuthForm({ name: '', password: '' })
      setMessages([])
      setUsers([])
      setAuthMode('login')
    } catch (error) {
      setAuthError(error.message || 'No se pudo completar la operacion.')
    } finally {
      setAuthLoading(false)
    }
  }

  const handleLogout = async () => {
    const token = auth?.token

    setAuth(null)
    setAuthForm({ name: '', password: '' })
    setAuthMode('login')
    setAuthError('')
    setSocketError('')

    const socket = socketRef.current
    if (socket) {
      socket.auth = {}
      socket.disconnect()
    }

    if (token) {
      try {
        await fetch(`${apiBase}/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        })
      } catch {
        // ignore logout errors
      }
    }
  }

  // FunciÃ³n para enviar indicador de "escribiendo"
  const handleTyping = (isTyping) => {
    const socket = socketRef.current
    if (!socket || !selectedChat || selectedChat === 'general') return

    if (typingTimeoutRef.current[selectedChat]) {
      clearTimeout(typingTimeoutRef.current[selectedChat])
    }

    socket.emit('user:typing', {
      recipientId: selectedChat,
      isTyping,
    })

    if (isTyping) {
      typingTimeoutRef.current[selectedChat] = setTimeout(() => {
        socket.emit('user:typing', {
          recipientId: selectedChat,
          isTyping: false,
        })
      }, 2000)
    }
  }

  // Modificar el manejo de selecciÃ³n de chat
  const handleChatSelect = (chatId) => {
    selectedChatRef.current = chatId;
    setSelectedChat(chatId);
    setUnreadCounts((prev) => ({
      ...prev,
      [chatId]: 0,
    }));
    // En mÃ³vil, ocultar la lista al seleccionar un chat
    if (window.innerWidth < 1024) {
      setShowMobileList(false);
    }
  };

  // Modificar el handleSubmit para incluir scroll despuÃ©s de enviar
  const handleSubmit = (event) => {
    event.preventDefault();
    if (!auth?.user || !draft.trim() || connectionStatus !== 'connected') return;

    const socket = socketRef.current;
    if (!socket) return;

    if (selectedChat === 'general') {
      socket.emit('chat:message', { content: draft.trim() });
    } else {
      socket.emit('private:message', {
        content: draft.trim(),
        recipientId: selectedChat,
      });
    }

    setDraft('');
    handleTyping(false);

    // Scroll instantáneo después de enviar
    const container = messageListRef.current;
    if (container) {
      setTimeout(() => {
        container.scrollTop = container.scrollHeight;
      }, 50);
    }
    // Mantener el focus en el textarea
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const statusColor =
    {
      connected: 'bg-green-500',
      connecting: 'bg-yellow-400',
      disconnected: 'bg-gray-400',
      error: 'bg-red-500',
    }[connectionStatus] || 'bg-gray-400'

  const canSend =
    Boolean(draft.trim()) &&
    connectionStatus === 'connected' &&
    Boolean(auth?.user)

  const submitLabel =
    authMode === 'register' ? 'Registrarme' : 'Entrar'

  if (!auth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-messenger-background px-4 py-10 sm:px-6 lg:px-8">
        <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-100 sm:p-8">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold text-gray-900">
              Messenger Chat
            </h1>
            <div className="flex rounded-full bg-slate-100 p-1 text-sm font-medium text-gray-600">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login')
                  setAuthError('')
                }}
                className={`rounded-full px-3 py-1 transition ${
                  authMode === 'login'
                    ? 'bg-white text-messenger-blue shadow-sm'
                    : 'hover:text-gray-900'
                }`}
              >
                Iniciar
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register')
                  setAuthError('')
                }}
                className={`rounded-full px-3 py-1 transition ${
                  authMode === 'register'
                    ? 'bg-white text-messenger-blue shadow-sm'
                    : 'hover:text-gray-900'
                }`}
              >
                Registrar
              </button>
            </div>
          </div>
          <p className="mt-2 text-sm text-gray-500">
            {authMode === 'register'
              ? 'Crea una cuenta para unirte a la sala.'
              : 'Inicia sesion con tu nombre y contrasena.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label className="text-xs uppercase tracking-wide text-gray-500">
                Nombre
              </label>
              <input
                value={authForm.name}
                onChange={(event) =>
                  setAuthForm((form) => ({
                    ...form,
                    name: event.target.value.slice(0, 32),
                  }))
                }
                placeholder="Tu nombre para mostrar"
                className="mt-1 w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-messenger-blue focus:ring-2 focus:ring-messenger-blue/30"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs uppercase tracking-wide text-gray-500">
                  Contrasena
                </label>
                {authMode === 'register' && (
                  <span className="text-xs text-gray-400">
                    Minimo 6 caracteres
                  </span>
                )}
              </div>
              <input
                type="password"
                value={authForm.password}
                onChange={(event) =>
                  setAuthForm((form) => ({
                    ...form,
                    password: event.target.value,
                  }))
                }
                placeholder="Contraseña"
                className="mt-1 w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-messenger-blue focus:ring-2 focus:ring-messenger-blue/30"
              />
            </div>

            {authError && (
              <p className="rounded-2xl bg-red-50 px-4 py-2 text-xs text-red-600">
                {authError}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-full bg-messenger-blue px-4 py-3 text-sm font-semibold text-white shadow transition hover:bg-messenger-blue/90 disabled:cursor-not-allowed disabled:bg-messenger-blue/60"
              disabled={authLoading}
            >
              {authLoading ? 'Procesando...' : submitLabel}
            </button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div
      className="flex min-h-0 max-h-screen overflow-hidden bg-messenger-background"
      style={{ height: 'calc(var(--vh, 100vh))' }}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-1 lg:gap-6 lg:p-6">
        {/* Lista de chats - visible en desktop y controlada en mÃ³vil */}
        <aside className={`${
          showMobileList ? 'flex' : 'hidden'
        } w-full flex-col bg-white lg:flex lg:w-80 lg:flex-shrink-0 lg:rounded-3xl lg:shadow-xl`}>
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-lg font-semibold text-gray-900">Chats</h2>
            <p className="text-sm text-gray-500">
              Chat general y mensajes directos
            </p>
          </div>

          <div className="border-b border-slate-100 px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs uppercase tracking-wide text-gray-400">
                  Sesion activa
                </span>
                <p className="text-sm font-semibold text-gray-900">
                  {auth.user.name}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-gray-600 transition hover:border-messenger-blue hover:text-messenger-blue"
              >
                Cerrar sesion
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-4">
            {/* Chat General */}
            <div
              onClick={() => handleChatSelect('general')}
              className={`mb-4 flex w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 transition hover:bg-slate-50 ${
                selectedChat === 'general'
                  ? 'bg-messenger-blue/10 ring-2 ring-messenger-blue'
                  : 'bg-white shadow-sm'
              }`}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-messenger-blue/10 text-messenger-blue">
                #
              </div>
              <div className="flex flex-1 flex-col">
                <span className="font-semibold text-gray-900">Chat General</span>
                <span className="text-xs text-gray-500">
                  Sala de chat pública
                </span>
              </div>
              {unreadCounts['general'] > 0 && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-messenger-blue text-xs text-white">
                  {unreadCounts['general']}
                </span>
              )}
            </div>

            <div className="mb-2 px-4">
              <h3 className="text-xs font-medium uppercase text-gray-500">
                Mensajes Directos
              </h3>
            </div>

            {sortedUsers.length === 0 ? (
              <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-gray-500">
                Todavia no hay usuarios registrados.
              </p>
            ) : (
              <div className="flex-1 overflow-y-auto px-2 py-4">
                {sortedUsers.map((user) => {
                  if (user.id === auth.user.id) return null;
                  const isOnline = user.status === 'online';
                  const initial = user.name?.charAt(0)?.toUpperCase() || '?';
                  const isTyping = typingUsers[user.id];
                  const unreadCount = unreadCounts[user.id] || 0;
                  const [bgColor, textColor] = getHashColor(user.id);

                  return (
                    <div
                      key={user.id}
                      onClick={() => handleChatSelect(user.id)}
                      className={`mb-2 flex w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 transition hover:bg-slate-50 ${
                        selectedChat === user.id
                          ? 'bg-messenger-blue/10 ring-2 ring-messenger-blue'
                          : 'bg-white shadow-sm'
                      }`}
                    >
                      <div className={`flex h-10 w-10 items-center justify-center rounded-full font-semibold ${bgColor} ${textColor}`}>
                        {initial}
                      </div>
                      <div className="flex flex-1 flex-col">
                        <span className="font-semibold text-gray-900">
                          {user.name}
                        </span>
                        {isTyping ? (
                          <span className="text-xs text-messenger-blue">
                            Escribiendo...
                          </span>
                        ) : (
                          <span className={`text-xs ${
                            isOnline ? 'text-green-500' : 'text-gray-400'
                          }`}>
                            {isOnline ? 'En línea' : 'Desconectado'}
                          </span>
                        )}
                      </div>
                      {unreadCount > 0 && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-messenger-blue text-xs text-white">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Contenedor del chat */}
        <div className={`${
          showMobileList ? 'hidden lg:flex' : 'flex'
        } flex-1 flex-col bg-white lg:rounded-3xl lg:shadow-xl`}>
          <header className="flex items-center border-b border-slate-200 px-4 py-3">
            {!showMobileList && (
              <button
                onClick={() => setShowMobileList(true)}
                className="mr-3 rounded-full p-2 text-gray-600 hover:bg-gray-100 lg:hidden"
              >
                <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
            )}
            <div>
              <h1 className="text-xl font-semibold text-gray-900">
                {selectedChat === 'general' 
                  ? 'Chat General'
                  : users.find(u => u.id === selectedChat)?.name || 'Chat'}
              </h1>
              <p className="text-sm text-gray-500">
                {selectedChat === 'general'
                  ? 'Sala de chat pública'
                  : 'Mensaje directo'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {auth?.user && (
                <div className="hidden flex-col text-right sm:flex">
                  <span className="text-xs uppercase tracking-wide text-gray-400">
                    Usuario
                  </span>
                  <span className="text-sm font-semibold text-gray-900">
                    {auth.user.name}
                  </span>
                </div>
              )}
              <div className="flex items-center gap-2 rounded-full bg-slate-100 px-4 py-1.5">
                <span className={`h-2 w-2 rounded-full ${statusColor}`}></span>
                <span className="text-xs font-medium uppercase tracking-wide text-gray-600">
                  {connectionStatus === 'connected'
                    ? 'En linea'
                    : connectionStatus === 'connecting'
                    ? 'Conectando'
                    : connectionStatus === 'error'
                    ? 'Error'
                    : 'Desconectado'}
                </span>
              </div>
            </div>
          </header>

          <main 
            ref={messageListRef}
            className="flex-1 overflow-y-auto px-4 py-6"
            style={{ 
              height: 'calc(100vh - 140px)', // Altura total - header - form
              minHeight: 0
            }}
          >
            <div className="flex flex-col gap-3">
              {socketError && (
                <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600">
                  {socketError}
                </div>
              )}

              {currentMessages.length === 0 ? (
                <div className="flex flex-1 items-center justify-center text-center">
                  <div className="max-w-sm rounded-3xl bg-white px-6 py-4 shadow-md">
                    <h2 className="text-lg font-semibold text-gray-800">
                      {auth?.user
                        ? 'Comienza la conversacion'
                        : 'Inicia sesion para comenzar'}
                    </h2>
                    <p className="mt-1 text-sm text-gray-500">
                      {auth?.user
                        ? 'Escribe un mensaje abajo y compartelo con todos los conectados.'
                        : 'Ingresa con tu usuario para enviar y recibir mensajes.'}
                    </p>
                  </div>
                </div>
              ) : (
                currentMessages.map((message) => {
                  const senderName = message.senderName || message.sender || 'Anon';
                  const isMine = auth?.user?.id && message.senderId === auth.user.id;
                  const initial = senderName.charAt(0).toUpperCase();
                  const [bgColor, textColor] = isMine ? ['bg-messenger-blue/10', 'text-messenger-blue'] : getHashColor(message.senderId);
                  return (
                    <MessageBubble
                      key={message.id}
                      message={message}
                      isMine={isMine}
                      senderName={senderName}
                      initial={initial}
                      bgColor={bgColor}
                      textColor={textColor}
                      formatTime={formatTime}
                    />
                  );
                })
              )}
            </div>
          </main>

          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-200 bg-white p-4"
          >
            <div className="flex items-center gap-3 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 shadow-inner focus-within:border-messenger-blue focus-within:ring-2 focus-within:ring-messenger-blue/30">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                }}
                placeholder={
                  auth?.user
                    ? 'Escribe un mensaje...'
                    : 'Inicia sesion para escribir...'
                }
                rows={1}
                disabled={connectionStatus !== 'connected' || !auth?.user}
                className="max-h-24 flex-1 resize-none border-none bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 disabled:cursor-not-allowed disabled:text-gray-400 sm:text-base"
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    handleSubmit(event)
                  }
                }}
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-full bg-messenger-blue px-5 py-2 text-sm font-semibold text-white shadow transition hover:bg-messenger-blue/90 active:scale-95 disabled:cursor-not-allowed disabled:bg-messenger-blue/60"
                disabled={!canSend}
              >
                Enviar
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default App
