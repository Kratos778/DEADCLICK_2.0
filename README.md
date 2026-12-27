# DEADCLICK 2.0

The owner's original game, `deadclick_fps.html`, is the source of truth. The retired modular client is not used.

## Project files

- `deadclick_fps.html` — original game, now with FPS/TPS camera selection.
- `sw.js` — service worker for caching the game shell and Three.js.
- `manifest.webmanifest` and `icon.svg` — installable web-app metadata.
- `server/` — Node.js HTTP server and 1v1 PvP relay.

## Online and offline

The first visit must happen while online and through HTTPS or localhost:

1. The browser loads the game and downloads Three.js r128 from cdnjs.
2. The page stores a same-origin copy in Cache Storage.
3. The service worker caches the game shell and serves the saved Three.js file on later visits.
4. After the initial successful online load, the game can open offline from the same browser/profile.

Opening the HTML directly with `file://` does not provide service-worker offline support. Browser storage can also be cleared by the user or the browser, so the cache is persistent under normal use, not guaranteed forever.

## Run locally

Requirements: Node.js 18 or newer.

```sh
cd server
npm start
```

Open `http://localhost:3000`. The service worker is available on localhost.

## PvP protocol

- `GET /events?id=<playerId>&m=<mapIndex>` — Server-Sent Events connection.
- `POST /msg?id=<playerId>` — sends player state, hit, and death messages.
- `GET /health` — server status.

The first player in the active session chooses the map; the second player receives that map. The relay is currently one shared in-memory 1v1 room. It is a development prototype, not a production matchmaking service.

For public online PvP, deploy the Node server on a host that supports a persistent Node process and SSE, then serve the game from the same origin. A static-only website host cannot run this server by itself.

## Current gameplay work

- FPS remains available.
- TPS is selectable in Settings → Perspetiva. It uses a third-person follow camera and a visible player model; this is an initial implementation and still needs gameplay validation.
- PvP code and server endpoints are connected at protocol level, but two-client live testing is still required.
- Mobile touch controls and configurable keyboard bindings remain in the original HTML.

## Validation status

JavaScript syntax checks passed for the HTML inline scripts, Node server, and service worker. This does not replace browser testing. Still required: two real browser clients, map agreement, hit/death synchronization, reconnect behavior, FPS/TPS collision and aiming, mobile testing, and a true offline reload after the first online visit.

Do not replace `deadclick_fps.html` with the retired modular shell when extending gameplay.
