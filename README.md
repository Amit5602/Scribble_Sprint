# Scribble Sprint

Scribble Sprint is our take on skribbl.io: one person draws a word, everyone else guesses in real time, and the room keeps score until the winner is decided.

## What It Does

- You can create a public room or a private one.
- Players can join with a room code or quick-join a public lobby.
- The host controls when the game starts.
- Every round rotates the drawer, so everyone gets a turn.
- The drawer picks a word, then everyone sees the canvas update live.
- Players can use pen, eraser, undo, and clear while drawing.
- Guessing, chat, hints, score tracking, and the final winner screen are all part of the flow.

## Tech Stack

- Frontend: React, Vite, HTML5 Canvas
- Backend: Node.js, Express
- Real-time sync: Socket.IO
- State: In-memory room and game state

## How To Run It Locally

Install dependencies once:

```bash
npm install
```

Then start the backend in one terminal:

```bash
npm run dev:backend
```

Start the frontend in another terminal:

```bash
npm run dev:frontend
```

Open the app here:

```bash
http://localhost:5173/
```

You can also run each side from inside its own folder if that feels easier:

```bash
cd backend
npm run dev
```

```bash
cd frontend
npm run dev
```

For a production-style local check:

```bash
npm run build
npm start
```

Then open:

```bash
http://localhost:3000
```

## Quick Test

Run the multiplayer smoke test when you want to sanity-check the whole loop:

```bash
npm run qa
```

It covers the core path: create room, join room, ready up, start the game, pick a word, guess correctly, score points, and finish the match.

## Code Shape

- `backend/server.js` starts the app.
- `backend/index.js` wires Express and Socket.IO together.
- `backend/models/` holds the room and player data objects.
- `backend/services/` handles room flow, rounds, and socket events.
- `frontend/src/App.jsx` handles the UI, canvas, and client-side socket events.
- `frontend/src/styles.css` handles the visual layout.
- `ARCHITECTURE.md` has a shorter breakdown of how the pieces fit together.

## Deployment

This project is meant for platforms that support Node.js servers and WebSockets, like Render or Railway.

The usual flow is:

1. Push the repo to GitHub.
2. Create a new web service on Render or Railway.
3. Use `npm run build` as the build command.
4. Use `npm start` as the start command.
5. Paste the live URL below before submission.

## Live URL

```text
https://scribble-sprint.onrender.com
```

## A Small Note

This version keeps game state in memory, so a server restart clears active rooms and scores. That is fine for the assignment, but it is something we would add persistence for in a production version.
