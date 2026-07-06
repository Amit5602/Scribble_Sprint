const { spawn } = require("child_process");
const path = require("path");
const { io } = require("socket.io-client");

const projectRoot = path.resolve(__dirname, "..");
const serverPath = path.join(projectRoot, "backend", "server.js");
const testPort = 4310;
const baseUrl = `http://127.0.0.1:${testPort}`;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const server = spawn(process.execPath, [serverPath], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(testPort) },
    stdio: ["ignore", "pipe", "pipe"]
  });

  server.stdout.on("data", () => {});
  server.stderr.on("data", () => {});

  await wait(1500);

  const clients = {
    Host: io(baseUrl, { transports: ["websocket"] }),
    Guest: io(baseUrl, { transports: ["websocket"] })
  };

  const chosenWords = new Map();
  const readyEmitted = new Set();
  let started = false;
  let turnGuessed = false;
  let finalState = null;
  let gameOverPayload = null;

  return await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Smoke test timed out before game_over."));
    }, 30000);

    function cleanup() {
      clearTimeout(timeout);
      Object.values(clients).forEach((client) => client.disconnect());
      server.kill();
    }

    function socketLabelById(socketId) {
      return Object.entries(clients).find(([, socket]) => socket.id === socketId)?.[0];
    }

    function maybeResolveGameOver(resolve, reject) {
      if (!gameOverPayload || !finalState) {
        return;
      }
      try {
        const { winner, leaderboard } = gameOverPayload;
        if (!winner || !leaderboard?.length) {
          throw new Error("Missing winner or leaderboard in game_over.");
        }
        if (finalState.phase !== "game-over") {
          throw new Error("Missing final game-over state.");
        }
        if (finalState.timeLeft !== null) {
          throw new Error("Final game state should not keep a countdown timer.");
        }
        if (finalState.round > finalState.totalRounds) {
          throw new Error("Final game state should not display a round beyond total rounds.");
        }
        cleanup();
        resolve({
          winner: winner.name,
          leaderboard: leaderboard.map((player) => `${player.name}:${player.score}`).join(", ")
        });
      } catch (error) {
        cleanup();
        reject(error);
      }
    }

    clients.Host.on("connect", () => {
      clients.Host.emit("create_room", {
        hostName: "Host",
        settings: { rounds: 1, drawTime: 20, wordChoices: 3, hintCount: 2, maxPlayers: 4 },
        isPrivate: true
      });
    });

    clients.Host.on("room_created", ({ roomId }) => {
      clients.Guest.emit("join_room", { roomId, playerName: "Guest" });
    });

    for (const [label, socket] of Object.entries(clients)) {
      socket.on("game_state", (state) => {
        if (state.phase === "game-over") {
          finalState = state;
          maybeResolveGameOver(resolve, reject);
        }

        if (state.phase === "lobby" && state.players.length === 2) {
          const allReady = state.players.every((player) => player.isReady);
          const selfPlayer = state.players.find((player) => player.id === socket.id);

          if (selfPlayer && !selfPlayer.isReady && !readyEmitted.has(socket.id)) {
            readyEmitted.add(socket.id);
            socket.emit("toggle_ready");
            return;
          }

          if (!started && label === "Host" && allReady) {
            started = true;
            socket.emit("start_game");
            return;
          }
        }

        if (!started && label === "Host" && state.phase === "lobby" && state.players.length === 2 && state.players.every((player) => player.isReady)) {
          started = true;
          socket.emit("start_game");
          return;
        }

        if (state.phase === "word-selection" && state.drawerId === socket.id && state.wordOptions?.length) {
          turnGuessed = false;
          const word = state.wordOptions[0];
          chosenWords.set(socket.id, word);
          socket.emit("word_chosen", { word });
          return;
        }

        if (state.phase === "drawing" && state.drawerId !== socket.id && !turnGuessed) {
          const drawerLabel = socketLabelById(state.drawerId);
          const word = chosenWords.get(state.drawerId);
          if (drawerLabel && word) {
            turnGuessed = true;
            setTimeout(() => {
              socket.emit("guess", { text: word });
            }, 300);
          }
        }
      });

      socket.on("game_over", ({ winner, leaderboard }) => {
        gameOverPayload = { winner, leaderboard };
        maybeResolveGameOver(resolve, reject);
      });
    }
  });
}

run()
  .then((result) => {
    console.log(`Smoke test passed. Winner: ${result.winner}. Leaderboard: ${result.leaderboard}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
