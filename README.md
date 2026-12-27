# DEADCLICK 2.0

DEADCLICK 2.0 uses the game supplied by the project owner as its main client:
**`deadclick_fps.html`**. The older modular client shell is not the source of truth.

## Current structure

- `deadclick_fps.html` — main game prototype (Three.js r128).
- `server/` — lightweight Node.js relay for the prototype's 1v1 PvP protocol.

## Run locally

Requirements: Node.js 18 or newer.

```sh
cd server
npm start
```

Then open the game through the server origin (not with `file://`). The current HTML expects these endpoints:

- `GET /events?id=<playerId>&m=<mapIndex>` — opens an SSE connection and returns `{t:"hello", slot, map}`.
- `POST /msg?id=<playerId>` — relays the game's `s`, `hit`, and `dead` messages to the other player.
- `GET /health` — server health and current room status.

The first player selects the map; the second player receives that same map. The server currently supports one shared 1v1 room in memory. It is a prototype relay, not yet production-hardened matchmaking.

## Important prototype limitations

- The HTML loads `three.min.js` from the same folder if present, otherwise it falls back to the Three.js r128 CDN. Fully offline operation therefore requires the local library file.
- PvP requires the game to be served from the same origin as this server. For public online play, deploy the server and configure the client URL/origin accordingly.
- Reconnection, authoritative hit validation, persistent rooms, authentication, and production abuse protection still need work and testing.
- Mobile touch HUD placement is currently fixed in the HTML; it is not yet a draggable/configurable HUD.

Do not replace `deadclick_fps.html` with the retired modular shell when extending gameplay.
