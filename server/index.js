import http from 'http';
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const messagesFilePath = join(__dirname, 'messages.txt');
const usersFilePath = join(__dirname, 'users.json');

const app = express();
const server = http.createServer(app);

const defaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://192.168.1.6:5173',
  
  
   // Tu IP específica
];

const io = new Server(server, {
  cors: {
    origin: defaultOrigins,
    methods: ['GET', 'POST'],
    credentials: true
  },
});

app.use(cors({
  origin: defaultOrigins,
  credentials: true,
  optionsSuccessStatus: 200
}));
app.use(express.json());

const sanitizeUser = (user) => ({ id: user.id, name: user.name });

const readPersistedUsers = async () => {
  try {
    const raw = await fs.readFile(usersFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((user) => {
        const name =
          typeof user.name === 'string' ? user.name.trim() : '';
        const passwordHash =
          typeof user.passwordHash === 'string'
            ? user.passwordHash
            : null;

        if (!name || !passwordHash) return null;

        return {
          id: user.id || randomUUID(),
          name,
          passwordHash,
        };
      })
      .filter(Boolean);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Failed to read stored users', error);
    }
    return [];
  }
};

const writeUsersToFile = async (users) => {
  try {
    await fs.writeFile(
      usersFilePath,
      JSON.stringify(
        users.map((user) => ({
          id: user.id,
          name: user.name,
          passwordHash: user.passwordHash,
        })),
        null,
        2,
      ),
      'utf8',
    );
  } catch (error) {
    console.error('Failed to write users file', error);
  }
};

const readPersistedMessages = async (knownUsers = []) => {
  try {
    const raw = await fs.readFile(messagesFilePath, 'utf8');
    const usersById = new Map(knownUsers.map((user) => [user.id, user]));
    const usersByName = new Map(
      knownUsers.map((user) => [user.name.toLowerCase(), user]),
    );

    return raw
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        try {
          const parsed = JSON.parse(line);
          const rawSenderName =
            parsed.senderName !== undefined ? parsed.senderName : parsed.sender;
          const baseName = typeof rawSenderName === 'string'
            ? rawSenderName.trim()
            : '';
          const userFromId = parsed.senderId
            ? usersById.get(parsed.senderId)
            : null;
          const userFromName = baseName
            ? usersByName.get(baseName.toLowerCase())
            : null;
          const resolvedUser = userFromId || userFromName || null;

          const rawContent =
            parsed.content !== undefined ? parsed.content : '';
          const content =
            typeof rawContent === 'string' ? rawContent.trim() : '';
          if (!content) return null;

          return {
            id: parsed.id || randomUUID(),
            senderId: resolvedUser
              ? resolvedUser.id
              : parsed.senderId || null,
            senderName: resolvedUser
              ? resolvedUser.name
              : baseName || 'Anon',
            content,
            timestamp: parsed.timestamp || new Date().toISOString(),
          };
        } catch (error) {
          console.warn('Ignoring malformed chat message entry');
          return null;
        }
      })
      .filter(Boolean);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Failed to read stored messages', error);
    }
    return [];
  }
};

const appendMessageToFile = async (message) => {
  try {
    await fs.appendFile(
      messagesFilePath,
      `${JSON.stringify(message)}\n`,
      'utf8',
    );
  } catch (error) {
    console.error('Failed to persist chat message', error);
  }
};

// Añadir después de readPersistedMessages
const readPrivateMessages = async () => {
  try {
    const content = await fs.readFile(join(__dirname, 'private-messages.txt'), 'utf8');
    return content
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
};

const appendPrivateMessage = async (message) => {
  await fs.appendFile(
    join(__dirname, 'private-messages.txt'),
    `${JSON.stringify(message)}\n`,
    'utf8'
  );
};

const users = await readPersistedUsers();
const usersById = new Map(users.map((user) => [user.id, user]));
const messageHistory = await readPersistedMessages(users);

const onlineUserCounts = new Map();
const activeTokens = new Map();

const getUserSocket = (userId) => {
  if (!userId) return null;
  return [...io.sockets.sockets.values()].find(
    (socketInstance) => socketInstance.data.userId === userId,
  ) || null;
};

const getUserFromSocket = (socket) => {
  if (!socket) return null;
  const { userId } = socket.data || {};
  return usersById.get(userId) || null;
};

const getUsersWithStatus = () =>
  users.map((user) => ({
    ...sanitizeUser(user),
    status: onlineUserCounts.get(user.id) ? 'online' : 'offline',
  }));

const broadcastUsers = () => {
  io.emit('users:update', getUsersWithStatus());
};

const extractToken = (req) => {
  const header = typeof req.headers.authorization === 'string'
    ? req.headers.authorization
    : '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
};

const authenticateToken = (token) => {
  if (!token) return null;

  const userId = activeTokens.get(token);
  if (!userId) return null;

  const user = usersById.get(userId);
  if (!user) {
    activeTokens.delete(token);
    return null;
  }

  return user;
};

const requireAuth = (req, res, next) => {
  const token = extractToken(req);
  const user = authenticateToken(token);
  if (!user) {
    return res.status(401).json({ message: 'No autorizado.' });
  }

  req.user = user;
  req.token = token;
  return next();
};

const markUserOnline = (userId) => {
  const current = onlineUserCounts.get(userId) || 0;
  onlineUserCounts.set(userId, current + 1);
};

const markUserOffline = (userId) => {
  const current = onlineUserCounts.get(userId) || 0;
  if (current <= 1) {
    onlineUserCounts.delete(userId);
  } else {
    onlineUserCounts.set(userId, current - 1);
  }
};

const issueTokenForUser = (userId) => {
  const token = randomUUID();
  activeTokens.set(token, userId);
  return token;
};

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/auth/register', async (req, res) => {
  const nameRaw = req.body && typeof req.body.name !== 'undefined'
    ? req.body.name
    : '';
  const passwordRaw =
    req.body && typeof req.body.password !== 'undefined'
      ? req.body.password
      : '';

  const name = typeof nameRaw === 'string' ? nameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw.trim() : '';

  if (!name) {
    return res.status(400).json({ message: 'El nombre es obligatorio.' });
  }

  if (password.length < 6) {
    return res
      .status(400)
      .json({ message: 'La contrasena debe tener al menos 6 caracteres.' });
  }

  const nameExists = users.some(
    (user) => user.name.toLowerCase() === name.toLowerCase(),
  );
  if (nameExists) {
    return res
      .status(409)
      .json({ message: 'Ese nombre ya esta registrado.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const newUser = { id: randomUUID(), name, passwordHash };
  users.push(newUser);
  usersById.set(newUser.id, newUser);
  await writeUsersToFile(users);

  const token = issueTokenForUser(newUser.id);

  res.status(201).json({
    user: sanitizeUser(newUser),
    token,
  });

  broadcastUsers();
});

app.post('/auth/login', async (req, res) => {
  const nameRaw = req.body && typeof req.body.name !== 'undefined'
    ? req.body.name
    : '';
  const passwordRaw =
    req.body && typeof req.body.password !== 'undefined'
      ? req.body.password
      : '';

  const name = typeof nameRaw === 'string' ? nameRaw.trim() : '';
  const password = typeof passwordRaw === 'string' ? passwordRaw : '';

  if (!name || !password) {
    return res
      .status(400)
      .json({ message: 'Ingresa nombre y contrasena.' });
  }

  const user = users.find(
    (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
  );

  if (!user) {
    return res.status(401).json({ message: 'Credenciales invalidas.' });
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    return res.status(401).json({ message: 'Credenciales invalidas.' });
  }

  const token = issueTokenForUser(user.id);

  res.json({
    user: sanitizeUser(user),
    token,
  });
});

app.post('/auth/logout', requireAuth, (req, res) => {
  activeTokens.delete(req.token);
  res.json({ ok: true });
});

app.get('/users', requireAuth, (_req, res) => {
  res.json(getUsersWithStatus());
});

io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  const user = authenticateToken(typeof token === 'string' ? token : null);
  if (!user) {
    return next(new Error('No autorizado.'));
  }

  socket.data.userId = user.id;
  return next();
});

io.on('connection', (socket) => {
  const userId = socket.data.userId;
  markUserOnline(userId);
  socket.emit('chat:history', messageHistory);
  socket.emit('users:update', getUsersWithStatus());
  broadcastUsers();

  // Añadir manejo de historial privado
  socket.on('private:history:request', async () => {
    try {
      const user = usersById.get(socket.data.userId);
      if (!user) return;

      const allPrivateMessages = await readPrivateMessages();
      const userPrivateMessages = allPrivateMessages.filter(msg => 
        msg.senderId === user.id || msg.recipientId === user.id
      );

      socket.emit('private:history', userPrivateMessages);
    } catch (error) {
      console.error('Error loading private messages:', error);
    }
  });

  socket.on('chat:message', (message) => {
    const user = usersById.get(userId);
    if (!user || !message || typeof message !== 'object') return;

    const rawContent =
      typeof message.content !== 'undefined' ? message.content : '';
    const content = typeof rawContent === 'string' ? rawContent.trim() : '';
    if (!content) return;

    const chatMessage = {
      id: randomUUID(),
      senderId: user.id,
      senderName: user.name,
      content,
      timestamp: new Date().toISOString(),
    };

    messageHistory.push(chatMessage);
    appendMessageToFile(chatMessage).catch(() => {});
    io.emit('chat:message', chatMessage);
  });

  // Modificar el manejo de mensajes privados
  socket.on('private:message', async (data) => {
    try {
      const user = usersById.get(socket.data.userId);
      if (!user || !data?.content?.trim() || !data?.recipientId) return;

      const message = {
        id: randomUUID(),
        content: data.content.trim(),
        senderId: user.id,
        senderName: user.name,
        recipientId: data.recipientId,
        timestamp: new Date().toISOString()
      };

      await appendPrivateMessage(message);

      // Enviar al destinatario
      const recipientSocket = [...io.sockets.sockets.values()]
        .find(s => s.data.userId === data.recipientId);
      
      if (recipientSocket) {
        recipientSocket.emit('private:message', message);
      }

      // Enviar confirmación al remitente
      socket.emit('private:message', message);
    } catch (error) {
      console.error('Error sending private message:', error);
    }
  });

  socket.on('user:typing', async (data) => {
    try {
      const user = await getUserFromSocket(socket);
      if (!user) return;

      const recipientSocket = getUserSocket(data.recipientId);
      if (recipientSocket) {
        recipientSocket.emit('user:typing', {
          userId: user.id,
          isTyping: data.isTyping
        });
      }
    } catch (error) {
      console.error('Error handling typing indicator:', error);
    }
  });

  socket.on('disconnect', () => {
    markUserOffline(userId);
    broadcastUsers();
  });
});

const PORT = process.env.PORT || 4009;

server.listen(PORT, () => {
  console.log(`Server lisstssenisng on http://localhost:${PORT}`);
});
