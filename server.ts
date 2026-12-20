import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

interface RoomState {
  host: WebSocket | null;
  controllers: Set<WebSocket>;
  lastActive: number;
}

const rooms = new Map<string, RoomState>();

function sanitizeRoomCode(raw: string | null): string {
  if (!raw) return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function getOrCreateRoom(code: string): RoomState {
  let room = rooms.get(code);
  if (!room) {
    room = { host: null, controllers: new Set(), lastActive: Date.now() };
    rooms.set(code, room);
  }
  room.lastActive = Date.now();
  return room;
}

function safeSend(ws: WebSocket | null | undefined, payload: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

// Cleanup stale empty rooms periodically
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const hostAlive = room.host && room.host.readyState === WebSocket.OPEN;
    const hasControllers = room.controllers.size > 0;
    if (!hostAlive && !hasControllers && now - room.lastActive > 10 * 60 * 1000) {
      rooms.delete(code);
    }
  }
}, 60 * 1000);

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/download-zip', (_req, res) => {
    const zipPath = path.join(__dirname, 'public', 'apex-stunt-3d.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).send('Arquivo zip não encontrado.');
      return;
    }
    res.download(zipPath, 'apex-stunt-3d.zip');
  });

  // Create HTTP server so Express & WebSocket share port 3000
  const server = http.createServer(app);

  // Attach WebSocket relay for real-time phone QR controller
  const wss = new WebSocketServer({ server, path: '/ws/controller' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const roomCode = sanitizeRoomCode(url.searchParams.get('room'));
    const role = url.searchParams.get('role') === 'controller' ? 'controller' : 'host';

    if (!roomCode || roomCode.length < 3) {
      safeSend(ws, { type: 'error', message: 'Código de sala inválido.' });
      ws.close();
      return;
    }

    const room = getOrCreateRoom(roomCode);

    if (role === 'host') {
      if (room.host && room.host !== ws && room.host.readyState === WebSocket.OPEN) {
        safeSend(room.host, { type: 'replaced' });
        room.host.close();
      }
      room.host = ws;
      safeSend(ws, {
        type: 'joined',
        role: 'host',
        room: roomCode,
        controllers: room.controllers.size,
      });
    } else {
      if (room.controllers.size >= 2) {
        safeSend(ws, { type: 'error', message: 'Sala cheia.' });
        ws.close();
        return;
      }
      room.controllers.add(ws);
      safeSend(ws, {
        type: 'joined',
        role: 'controller',
        room: roomCode,
        hostOnline: Boolean(room.host && room.host.readyState === WebSocket.OPEN),
      });
      safeSend(room.host, {
        type: 'controller_status',
        connected: true,
        count: room.controllers.size,
      });
    }

    ws.on('message', (data) => {
      room.lastActive = Date.now();
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        safeSend(ws, { type: 'pong', ts: msg.ts });
        return;
      }

      if (role === 'controller') {
        // Relay validated input & action packets directly to desktop host
        if (msg.type === 'input') {
          const clamp = (v: unknown, min: number, max: number) =>
            typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : 0;
          safeSend(room.host, {
            type: 'input',
            throttle: clamp(msg.throttle, 0, 1),
            brake: clamp(msg.brake, 0, 1),
            lean: clamp(msg.lean, -1, 1),
            nitro: Boolean(msg.nitro),
          });
        } else if (msg.type === 'action') {
          const allowed = ['restart', 'pause', 'start', 'next', 'camera'];
          if (typeof msg.action === 'string' && allowed.includes(msg.action)) {
            safeSend(room.host, { type: 'action', action: msg.action });
          }
        }
      } else if (role === 'host') {
        // Relay compact HUD feedback (speed, wheelie, crash, finish) to connected phone(s)
        if (msg.type === 'telemetry') {
          for (const ctrl of room.controllers) {
            safeSend(ctrl, msg);
          }
        } else if (msg.type === 'haptic') {
          for (const ctrl of room.controllers) {
            safeSend(ctrl, { type: 'haptic', pattern: msg.pattern });
          }
        }
      }
    });

    ws.on('close', () => {
      if (role === 'host') {
        if (room.host === ws) {
          room.host = null;
        }
        for (const ctrl of room.controllers) {
          safeSend(ctrl, { type: 'host_status', online: false });
        }
      } else {
        room.controllers.delete(ws);
        safeSend(room.host, {
          type: 'controller_status',
          connected: room.controllers.size > 0,
          count: room.controllers.size,
        });
      }
    });
  });

  if (!isProd || process.env.DISABLE_HMR === 'true') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vértice Jogos server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
