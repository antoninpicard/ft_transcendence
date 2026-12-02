// Game WebSocket (/ws/game): pushes the duel events to the players and relays their progress
// to the opponent. Only open to a browser session: the session cookie is checked on upgrade.
import { WebSocketServer } from 'ws';
import { env } from '../config/env.js';
import { SESSION_COOKIE } from '../config/cookies.js';
import { resolveSession } from '../services/sessions.service.js';
import { findActiveDuel } from '../services/duels.service.js';
import { isValidProgress } from '../services/duelRules.js';
import { routeUpgrade } from './upgrades.js';

export const GAME_SOCKET_PATH = '/ws/game';

const HEARTBEAT_MS = 15_000;
const MAX_MESSAGES_PER_SECOND = 20;

export function readCookie(header, name) {
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1 || part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

// A page from another site must not open a socket with the player's cookie
export function isAllowedOrigin(req, origins = env.corsOrigins) {
  const origin = req.headers.origin;
  if (!origin || origins === '*') return true;
  if (origins.includes(origin)) return true;
  try {
    const host = req.headers['x-forwarded-host'] ?? req.headers.host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function authenticateUpgrade(req) {
  if (!isAllowedOrigin(req)) return null;
  const session = await resolveSession(readCookie(req.headers.cookie, SESSION_COOKIE));
  return session?.userId ?? null;
}

function reject(socket, status) {
  socket.on('error', () => {});
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

export function attachGameSocket(
  server,
  hub,
  { authenticate = authenticateUpgrade, activeDuel = findActiveDuel, heartbeatMs = HEARTBEAT_MS } = {},
) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 });

  routeUpgrade(server, GAME_SOCKET_PATH, async (req, socket, head) => {
    let userId = null;
    try {
      userId = await authenticate(req);
    } catch {
      userId = null;
    }
    if (!userId) return reject(socket, '401 Unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req, userId));
  });

  wss.on('connection', (ws, _req, userId) => {
    ws.isAlive = true;
    let windowStart = Date.now();
    let messages = 0;

    ws.on('error', () => {});
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', () => hub.disconnect(userId, ws));
    ws.on('message', (raw) => {
      const t = Date.now();
      if (t - windowStart >= 1000) {
        windowStart = t;
        messages = 0;
      }
      if (++messages > MAX_MESSAGES_PER_SECOND) return;
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (message?.type === 'progress' && isValidProgress(message.count)) {
        hub.relayProgress(userId, message.count);
      }
    });

    hub.connect(userId, ws);
    // After a server restart the hub is empty: the database knows the duel being played
    if (!hub.duelOf(userId)) {
      activeDuel(userId)
        .then((duel) => {
          if (duel && !hub.duelOf(userId)) hub.joinDuel(duel.duelId, userId, duel.opponentId);
        })
        .catch(() => {});
    }
  });

  // A dead connection (closed laptop) sends no close: without pings, it would never forfeit
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();
  wss.on('close', () => clearInterval(heartbeat));

  return wss;
}
