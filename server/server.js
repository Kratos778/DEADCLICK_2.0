"use strict";

const http = require("node:http");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS = 2;
const HEARTBEAT_MS = 20_000;
const MAX_BODY = 8_192;
const players = new Map();
let selectedMap = null;

function reply(res, status, value) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type"
  });
  res.end(JSON.stringify(value));
}

function validId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

function send(player, message) {
  if (player && !player.closed && !player.res.destroyed) {
    player.res.write(`data: ${JSON.stringify(message)}\n\n`);
  }
}

function opponentOf(id) {
  for (const [otherId, player] of players) {
    if (otherId !== id && !player.closed) return player;
  }
  return null;
}

function broadcast(id, message) {
  send(opponentOf(id), message);
}

function removePlayer(id, expected) {
  const player = players.get(id);
  // An old EventSource closing must not remove a newer reconnect using the same ID.
  if (!player || (expected && player !== expected)) return;

  player.closed = true;
  clearInterval(player.heartbeat);
  players.delete(id);
  broadcast(id, { t: "left" });

  if (players.size === 0) {
    selectedMap = null;
  }
}

function readJson(req, res, callback) {
  let body = "";
  let tooLarge = false;
  req.on("data", chunk => {
    if (tooLarge) return;
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY) {
      tooLarge = true;
      reply(res, 413, { error: "Message too large." });
      req.destroy();
    }
  });
  req.on("end", () => {
    if (tooLarge) return;
    try {
      callback(JSON.parse(body || "{}"));
    } catch {
      reply(res, 400, { error: "Malformed JSON." });
    }
  });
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

  if (req.method === "GET" && url.pathname === "/health") {
    return reply(res, 200, {
      ok: true,
      service: "deadclick-2-pvp",
      players: players.size,
      capacity: MAX_PLAYERS,
      map: selectedMap
    });
  }

  // Protocol used by deadclick_fps.html: GET /events?id=...&m=<map>
  if (req.method === "GET" && url.pathname === "/events") {
    const id = url.searchParams.get("id") || "";
    const requestedMap = Number(url.searchParams.get("m") || 0);

    if (!validId(id)) return reply(res, 400, { error: "Invalid player ID." });

    const existing = players.get(id);
    if (existing) removePlayer(id, existing);

    if (players.size >= MAX_PLAYERS) {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache, no-transform",
        "connection": "keep-alive",
        "access-control-allow-origin": "*"
      });
      res.write(`data: ${JSON.stringify({ t: "full" })}\n\n`);
      return res.end();
    }

    if (selectedMap === null) {
      selectedMap = Number.isInteger(requestedMap) && requestedMap >= 0 && requestedMap <= 5
        ? requestedMap : 0;
    }

    const occupiedSlots = new Set([...players.values()].map(p => p.slot));
    const slot = occupiedSlots.has(0) ? 1 : 0;
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      "connection": "keep-alive",
      "access-control-allow-origin": "*",
      "x-accel-buffering": "no"
    });
    res.write("retry: 2000\n\n");

    const player = { id, slot, res, closed: false, heartbeat: null };
    players.set(id, player);
    send(player, { t: "hello", slot, map: selectedMap });

    player.heartbeat = setInterval(() => {
      if (!player.closed && !res.destroyed) res.write(": heartbeat\n\n");
    }, HEARTBEAT_MS);

    res.on("close", () => removePlayer(id, player));
    return;
  }

  // Protocol used by deadclick_fps.html: POST /msg?id=... with {t: ...}
  if (req.method === "POST" && url.pathname === "/msg") {
    const id = url.searchParams.get("id") || "";
    if (!validId(id) || !players.has(id)) {
      return reply(res, 404, { error: "Player is not connected." });
    }

    return readJson(req, res, message => {
      if (!message || typeof message !== "object" || Array.isArray(message)) {
        return reply(res, 400, { error: "Invalid message." });
      }
      if (!["s", "hit", "dead"].includes(message.t)) {
        return reply(res, 400, { error: "Unsupported PvP message." });
      }

      // Keep client payloads small and prevent accidental unbounded values.
      if (message.t === "s") {
        for (const key of ["x", "y", "z", "yaw", "hp"]) {
          if (!Number.isFinite(message[key])) {
            return reply(res, 400, { error: "Invalid player state." });
          }
        }
      } else if (message.t === "hit" && (!Number.isFinite(message.d) || message.d < 0 || message.d > 100)) {
        return reply(res, 400, { error: "Invalid hit value." });
      }

      broadcast(id, message);
      return reply(res, 200, { ok: true });
    });
  }

  // Serve the owner's original HTML from the same origin as its PvP API.
  const staticFiles = {
    "/": ["deadclick_fps.html", "text/html; charset=utf-8"],
    "/deadclick_fps.html": ["deadclick_fps.html", "text/html; charset=utf-8"],
    "/three.min.js": ["three.min.js", "text/javascript; charset=utf-8"],
    "/sw.js": ["sw.js", "text/javascript; charset=utf-8"],
    "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json; charset=utf-8"],
    "/icon.svg": ["icon.svg", "image/svg+xml"]
  };
  if (req.method === "GET" && staticFiles[url.pathname]) {
    const [name, contentType] = staticFiles[url.pathname];
    const file = path.join(__dirname, "..", name);
    if (!fs.existsSync(file)) {
      return reply(res, 404, { error: name + " is missing from the project." });
    }
    res.writeHead(200, {
      "content-type": contentType,
      "cache-control": name === "sw.js" ? "no-cache" : "public, max-age=3600"
    });
    return fs.createReadStream(file).pipe(res);
  }

  return reply(res, 404, { error: "Not found." });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`DEADCLICK 2.0 PvP server listening on port ${PORT}`);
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
  for (const [id, player] of players) removePlayer(id, player);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
