# Chat en Tiempo Real

Proyecto full stack con React + Tailwind en el cliente y Express + Socket.IO en el servidor para ofrecer un chat estilo Messenger de Meta.

## Requisitos
- Node.js 18+
- npm 8+

## Instalacion
```bash
npm install
```
Esto instala las dependencias del monorepo y de cada workspace (`client` y `server`).

## Desarrollo
- `npm run dev`: inicia cliente (Vite) y servidor (Express) en paralelo con recarga en caliente y reinicio automatico gracias a Nodemon.
- `npm run dev:client`: solo interfaz en `http://localhost:5173`.
- `npm run dev:server`: solo API WebSocket en `http://localhost:4000`.

### Variables opcionales
- `VITE_SERVER_URL`: URL del backend para el cliente (por defecto `http://localhost:4000`).
- `PORT`: puerto del servidor Express (por defecto `4000`).
- `CLIENT_ORIGIN`: origen o lista separada por comas permitida para CORS (por defecto `http://localhost:5173,http://127.0.0.1:5173`).

## Build de produccion
```bash
npm run build
```
Genera los archivos estaticos en `client/dist`. Sirve el backend con `npm run start`.

## Estructura
- `client/`: Aplicacion React con Tailwind, permite registrar usuarios, seleccionar identidad y ver lista de conectados/desconectados en estilo Messenger.
- `server/`: Express + Socket.IO con historial persistido y seguimiento de presencia.
- `server/messages.txt`: almacenamiento de mensajes (JSON por linea).
- `server/users.json`: almacenamiento de usuarios registrados.

## Autenticacion y presencia
- Registro e inicio de sesion desde la UI con nombre + contrasena (minimo 6 caracteres). La sesion persiste en `localStorage`.
- Endpoints REST:
  - `POST /auth/register` con cuerpo `{ "name": "...", "password": "..." }`
  - `POST /auth/login` con el mismo formato (devuelve `{ user, token }`)
  - `POST /auth/logout` (requiere cabecera `Authorization: Bearer <token>`)
  - `GET /users` devuelve la lista de usuarios con su estado (`online`, `offline`) y tambien requiere token.
- El cliente incluye el token en el handshake de Socket.IO, por lo que no es necesario seleccionar usuario manualmente.
- Cada mensaje transmitido contiene `{ senderId, senderName, content, timestamp }` y se almacena en `server/messages.txt`.
- `server/users.json` guarda usuarios con sus contrasenas cifradas (`bcryptjs`).
