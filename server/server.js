const http = require("node:http");
const os = require("node:os");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS_PER_ROOM = 2;
const HEARTBEAT_MS = 25_000;
const rooms = new Map();

function json(res, status, data) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type"
  });
  res.end(JSON.stringify(data));
}

function getRoom(roomId) {
  if (!rooms.has(roomId)) rooms.set(roomId, { players: new Map(), map: 0 });
  return rooms.get(roomId);
}

function send(player, data) {
  if (!player.closed) player.res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function broadcast(room, exceptId, data) {
  for (const [id, player] of room.players) {
    if (id !== exceptId) send(player, data);
  }
}

function removePlayer(roomId, playerId) {
  const room = rooms.get(roomId);
  if (!room) return;
  const player = room.players.get(playerId);
  if (player) {
    player.closed = true;
    clearInterval(player.heartbeat);
    room.players.delete(playerId);
    broadcast(room, playerId, { type: "player-left" });
  }
  if (room.players.size === 0) rooms.delete(roomId);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type"
    });
    return res.end();
  }

  if (url.pathname === "/health" && req.method === "GET") {
    return json(res, 200, { ok: true, service: "deadclick-2-server" });
  }

  if (url.pathname === "/join" && req.method === "GET") {
    const roomId = (url.searchParams.get("room") || "pvp-1v1").slice(0, 48);
    const playerId = (url.searchParams.get("id") || "").slice(0, 64);
    const requestedMap = Number(url.searchParams.get("map") || 0);

    if (!/^[a-zA-Z0-9_-]+$/.test(roomId) || !/^[a-zA-Z0-9_-]{8,64}$/.test(playerId)) {
      return json(res, 400, { error: "Invalid room or player ID." });
    }

    const room = getRoom(roomId);
    if (room.players.size >= MAX_PLAYERS_PER_ROOM && !room.players.has(playerId)) {
      return json(res, 409, { error: "Room is full." });
    }

    if (room.players.size === 0) room.map = Number.isFinite(requestedMap) ? requestedMap : 0;
    const slot = room.players.has(playerId)
      ? room.players.get(playerId).slot
      : (room.players.size === 0 ? 0 : 1);

    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      "connection": "keep-alive",
      "access-control-allow-origin": "*"
    });
    res.write("\n");

    const player = { res, slot, closed: false, heartbeat: null };
    room.players.set(playerId, player);
    send(player, { type: "joined", playerId, slot, map: room.map, players: room.players.size });

    player.heartbeat = setInterval(() => {
      if (!player.closed) res.write(": heartbeat\n\n");
    }, HEARTBEAT_MS);

    req.on("close", () => removePlayer(roomId, playerId));
    return;
  }

  if (url.pathname === "/message" && req.method === "POST") {
    const roomId = (url.searchParams.get("room") || "pvp-1v1").slice(0, 48);
    const playerId = (url.searchParams.get("id") || "").slice(0, 64);
    const room = rooms.get(roomId);
    if (!room || !room.players.has(playerId)) {
      return json(res, 404, { error: "Player is not connected to this room." });
    }

    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 16_384) req.destroy();
    });
    req.on("end", () => {
      try {
        const message = JSON.parse(body);
        if (!message || typeof message !== "object" || Array.isArray(message)) {
          return json(res, 400, { error: "Invalid message." });
        }
        broadcast(room, playerId, { type: "peer-message", from: playerId, payload: message });
        return json(res, 200, { ok: true });
      } catch {
        return json(res, 400, { error: "Malformed JSON." });
      }
    });
    return;
  }

  return json(res, 404, { error: "Not found." });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`DEADCLICK 2.0 server listening on port ${PORT}`);
  if (process.env.NODE_ENV !== "production") {
    for (const entries of Object.values(os.networkInterfaces())) {
      for (const net of entries || []) {
        if (net.family === "IPv4" && !net.internal) {
          console.log(`LAN: http://${net.address}:${PORT}`);
        }
      }
    }
  }
});

function shutdown() {
  for (const [roomId, room] of rooms) {
    for (const playerId of room.players.keys()) removePlayer(roomId, playerId);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
