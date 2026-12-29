import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { arenas, newMatch, startShot, resolveShot, flightResolveMs, strafe, displayName, IMPACT_SECONDS, PRESENTATION_DELAY_MS } from './public/rules.js';

const files = {
  '/grove.js': ['public/grove.js', 'text/javascript'],
  '/grove-data.js': ['public/grove-data.js', 'text/javascript'],
  '/characters.js': ['public/characters.js', 'text/javascript'],
  '/': ['public/index.html', 'text/html'],
  '/style.css': ['public/style.css', 'text/css'],
  '/main.js': ['public/main.js', 'text/javascript'],
  '/scene.js': ['public/scene.js', 'text/javascript'],
  '/gorge.js': ['public/gorge.js', 'text/javascript'],
  '/reflector.js': ['node_modules/three/examples/jsm/objects/Reflector.js', 'text/javascript'],
  '/archery.js': ['public/archery.js', 'text/javascript'],
  '/effects.js': ['public/effects.js', 'text/javascript'],
  '/rules.js': ['public/rules.js', 'text/javascript'],
  '/three.module.js': ['node_modules/three/build/three.module.js', 'text/javascript'],
  '/three.core.js': ['node_modules/three/build/three.core.js', 'text/javascript']
};
const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  const entry = Object.hasOwn(files, path) && files[path];
  if (!entry) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL(entry[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': entry[1] + '; charset=utf-8' }).end(body);
  } catch {
    response.writeHead(500).end();
  }
});

const sockets = new WebSocketServer({ server, maxPayload: 2048 });
const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function roomCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}
function send(socket, data) {
  if (socket.readyState === 1) socket.send(JSON.stringify(data));
}
function broadcast(room, data) {
  room.players.forEach(socket => send(socket, data));
}
function advance(room) {
  const now = performance.now();
  const previous = [...room.positions];
  strafe(room.positions, room.directions, (now - room.lastMove) / 1000);
  room.lastMove = now;
  if (previous.some((x, index) => x !== room.positions[index])) {
    broadcast(room, { type: 'position', positions: room.positions });
  }
}
setInterval(() => {
  for (const room of rooms.values()) if (room.players.length === 2 && !room.state.finished) advance(room);
}, 45).unref();

sockets.on('connection', socket => {
  let room;
  function leave() {
    if (!room) return;
    if (rooms.get(room.code) === room) {
      rooms.delete(room.code);
      clearTimeout(room.timer);
      broadcast(room, { type: 'closed' });
    }
    room = undefined;
  }
  socket.on('close', leave);
  socket.on('message', raw => {
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (!message || typeof message !== 'object') return;
    if (room && rooms.get(room.code) !== room) room = undefined;
    if (message.type === 'leave') leave();
    const name = displayName(message.name);
    if (!room && (message.type === 'create' || message.type === 'join') && !name) {
      send(socket, { type: 'error', message: 'Enter a display name to play online.' });
      return;
    }
    if (!room && message.type === 'create' && Object.hasOwn(arenas, message.arena)) {
      const code = roomCode();
      room = { code, players: [socket], names: [name], state: newMatch(message.arena, message.unlimitedElements === true, message.distance), busy: false, positions: [0, 0], directions: [0, 0], lastMove: performance.now() };
      rooms.set(code, room);
      send(socket, { type: 'room', code, player: 0 });
    } else if (!room && message.type === 'join') {
      const candidate = rooms.get(message.code);
      if (!candidate || candidate.players.length !== 1) {
        send(socket, { type: 'error', message: 'Room unavailable. Check the code and try again.' });
        return;
      }
      room = candidate;
      room.players.push(socket);
      room.names.push(name);
      room.lastMove = performance.now();
      room.players.forEach((client, player) => send(client, { type: 'start', player, names: room.names, state: room.state, positions: room.positions }));
    } else if (room && room.players.length === 2 && !room.state.finished && message.type === 'move' && [-1, 0, 1].includes(message.direction)) {
      advance(room);
      room.directions[room.players.indexOf(socket)] = message.direction;
    } else if (room && room.players.length === 2 && !room.busy && message.type === 'shot') {
      advance(room);
      const shot = startShot(room.state, room.players.indexOf(socket), message.shot, room.positions);
      if (!shot) return;
      room.busy = true;
      const activeRoom = room;
      broadcast(activeRoom, { type: 'launch', shot, positions: activeRoom.positions });
      activeRoom.timer = setTimeout(() => {
        advance(activeRoom);
        activeRoom.state = resolveShot(activeRoom.state, shot, activeRoom.positions);
        broadcast(activeRoom, { type: 'impact', state: activeRoom.state, positions: activeRoom.positions });
        activeRoom.timer = setTimeout(() => {
          activeRoom.busy = false;
          broadcast(activeRoom, { type: 'ready' });
        }, IMPACT_SECONDS * 1000 + PRESENTATION_DELAY_MS);
      }, flightResolveMs(shot, activeRoom.state.arena, activeRoom.state.distance));
    }
  });
});

const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log('Arrowbound is ready on http://localhost:' + port));
