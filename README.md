# DEADCLICK 2.0

A new, independent development of DEADCLICK, planned as a 3D multiplayer game for PC and mobile, with online PvP (starting with 1v1).

## Project layout

- `client/` — browser game and assets.
- `server/` — online session and multiplayer relay server.

## Development status

This is the initial project scaffold. It is **not yet a playable game**. Gameplay, rendering, controls, HUD, maps, matchmaking, and persistence still need to be implemented and tested.

## Running the multiplayer server locally

Requirements: Node.js 18 or newer.

```sh
cd server
npm install
npm start
```

The server listens on port 3000 by default. For public online play, deploy the server to a Node.js hosting service and configure the client to use its public URL. Players should not need to install Node.js.

## Client

Open `client/index.html` in a browser for the initial client shell. The actual game client will be built here.
