# Architecture Overview

## Overview

Scribble Sprint is a real-time multiplayer drawing game built as a Node.js backend with a React frontend and a Socket.IO-based game server.

## Frontend

- `React + Vite` handles the UI and production build.
- `frontend/src/App.jsx` contains the main screens:
  - room creation and room join flow
  - lobby and player list
  - game canvas and drawing controls
  - chat and guess input
- The canvas uses the native `HTML5 Canvas API`.
- The client connects to the backend with `socket.io-client`.

## Backend

- `server.js` is a thin startup file.
- `backend/server.js` serves as the runtime entry point, while `backend/index.js` wires the built frontend and hosts the real-time game server.
- `Express` serves static assets from `dist/`.
- `Socket.IO` handles bidirectional real-time communication for:
  - room creation and join
  - game state updates
  - drawing strokes
  - guesses and chat
  - round and game completion events

## Core Game Model

The backend uses in-memory classes and service modules:

- `RoomManager`
  - creates and stores active rooms
  - finds public joinable rooms
- `GameRoom`
  - stores room settings, players, round state, timer state, strokes, and chat
  - manages drawer rotation, word masking, ready state, and game progression
- `Player`
  - stores player identity, host status, score, and guess status
- `gameFlow.js`
  - owns lobby, round progression, guessing, and socket event orchestration
- `utils.js`
  - provides shared helpers like code generation, shuffling, and normalization

## Real-Time Drawing Flow

1. The active drawer starts a stroke with `draw_start`.
2. Stroke points stream to the server with `draw_move`.
3. The server broadcasts those points to the other players in the room.
4. When the stroke finishes, `draw_end` commits the stroke to room state.
5. `draw_undo` and `canvas_clear` update the shared canvas state for everyone.

## Ready-Up And Hints

- Players can toggle ready status in the lobby.
- The host can start the game only after at least two players join and everyone is ready.
- Hint letters are revealed during the round based on the configured hint count.

## Guessing And Scoring

1. Non-drawer players send guesses using the `guess` event.
2. The server normalizes text using trim/lowercase matching.
3. Correct guesses award points to the guesser and bonus points to the drawer.
4. When everyone guesses correctly or time expires, the round ends.
5. After all rounds are complete, the server emits `game_over` with the winner and leaderboard.

## Deployment Model

- Build the frontend with `npm run build`
- Start the app with `npm start`
- Deploy on platforms that support WebSockets, such as Render or Railway
