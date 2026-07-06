const socket = io();
const state = {
  selfId: null,
  roomId: null,
  phase: "lobby",
  hostId: null,
  drawerId: null,
  players: [],
  chat: [],
  drawingEnabled: false,
  currentStroke: null,
  strokes: [],
  liveTimeLeft: null,
  brushColor: "#f97316",
  brushSize: 4
};

const authCard = document.getElementById("authCard");
const gameView = document.getElementById("gameView");
const connectionStatus = document.getElementById("connectionStatus");
const playerNameInput = document.getElementById("playerName");
const roomCodeInput = document.getElementById("roomCode");
const createPublicRoomBtn = document.getElementById("createPublicRoom");
const createPrivateRoomBtn = document.getElementById("createPrivateRoom");
const joinRoomBtn = document.getElementById("joinRoom");
const quickJoinBtn = document.getElementById("quickJoin");
const startGameBtn = document.getElementById("startGame");
const playersList = document.getElementById("playersList");
const roomIdLabel = document.getElementById("roomIdLabel");
const roundLabel = document.getElementById("roundLabel");
const drawerLabel = document.getElementById("drawerLabel");
const wordLabel = document.getElementById("wordLabel");
const timerLabel = document.getElementById("timerLabel");
const phaseLabel = document.getElementById("phaseLabel");
const messages = document.getElementById("messages");
const messageInput = document.getElementById("messageInput");
const sendMessageBtn = document.getElementById("sendMessage");
const wordChoicesBar = document.getElementById("wordChoicesBar");
const brushColorInput = document.getElementById("brushColor");
const brushSizeInput = document.getElementById("brushSize");
const undoBtn = document.getElementById("undoBtn");
const clearBtn = document.getElementById("clearBtn");
const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
let countdownTimer = null;

function getSettings() {
  return {
    maxPlayers: document.getElementById("maxPlayers").value,
    rounds: document.getElementById("rounds").value,
    drawTime: document.getElementById("drawTime").value,
    wordChoices: document.getElementById("wordChoices").value
  };
}

function getPlayerName() {
  return playerNameInput.value.trim() || "Player";
}

function setScreen(inRoom) {
  authCard.classList.toggle("hidden", inRoom);
  gameView.classList.toggle("hidden", !inRoom);
}

function appendMessage(text, type = "chat", meta = "") {
  const item = document.createElement("div");
  item.className = `message ${type}`;
  item.innerHTML = meta ? `<strong>${meta}</strong><div>${text}</div>` : `<div>${text}</div>`;
  messages.appendChild(item);
  messages.scrollTop = messages.scrollHeight;
}

function resetCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function drawStroke(stroke) {
  if (!stroke || !stroke.points || stroke.points.length < 2) {
    return;
  }
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
  for (let i = 1; i < stroke.points.length; i += 1) {
    ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
  }
  ctx.stroke();
}

function drawScene(includeCurrent = true) {
  resetCanvas();
  state.strokes.forEach(drawStroke);
  if (includeCurrent && state.currentStroke) {
    drawStroke(state.currentStroke);
  }
}

function renderPlayers() {
  playersList.innerHTML = "";
  [...state.players]
    .sort((a, b) => b.score - a.score)
    .forEach((player) => {
      const div = document.createElement("div");
      div.className = "player-card";
      div.innerHTML = `
        <strong>${player.name}${player.id === state.selfId ? " (You)" : ""}</strong>
        <span>${player.isHost ? "Host" : "Player"}</span>
        <span class="score">${player.score} pts</span>
      `;
      playersList.appendChild(div);
    });
}

function renderChat(chatItems) {
  messages.innerHTML = "";
  chatItems.forEach((item) => {
    if (item.type === "system") {
      appendMessage(item.text, "system");
      return;
    }
    appendMessage(item.text, item.type, item.playerName);
  });
}

function updateControls() {
  const isDrawer = state.drawerId === state.selfId;
  state.drawingEnabled = isDrawer && state.phase === "drawing";
  undoBtn.disabled = !state.drawingEnabled;
  clearBtn.disabled = !state.drawingEnabled;
  brushColorInput.disabled = !state.drawingEnabled;
  brushSizeInput.disabled = !state.drawingEnabled;
  startGameBtn.classList.toggle("hidden", state.selfId !== state.hostId || state.phase !== "lobby");
}

function setTimer(seconds) {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  state.liveTimeLeft = seconds;
  timerLabel.textContent = seconds !== null ? `${seconds}s left` : "Waiting";
  if (seconds === null) {
    return;
  }
  countdownTimer = setInterval(() => {
    if (state.liveTimeLeft === null) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      return;
    }
    state.liveTimeLeft = Math.max(0, state.liveTimeLeft - 1);
    timerLabel.textContent = `${state.liveTimeLeft}s left`;
    if (state.liveTimeLeft === 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }, 1000);
}

function applyGameState(nextState) {
  state.roomId = nextState.roomId;
  state.phase = nextState.phase;
  state.hostId = nextState.hostId;
  state.drawerId = nextState.drawerId;
  state.players = nextState.players;
  state.chat = nextState.chat || [];
  state.strokes = nextState.strokes || [];
  state.currentStroke = null;

  setScreen(true);
  roomIdLabel.textContent = nextState.roomId;
  roundLabel.textContent = `${nextState.round}/${nextState.totalRounds}`;
  drawerLabel.textContent = nextState.drawerName || "-";
  wordLabel.textContent = nextState.word || "Waiting...";
  phaseLabel.textContent = nextState.phase.replace("-", " ");
  setTimer(nextState.timeLeft);

  renderPlayers();
  renderChat(state.chat);
  updateControls();

  wordChoicesBar.innerHTML = "";
  const shouldShowChoices = state.drawerId === state.selfId && nextState.wordOptions?.length;
  wordChoicesBar.classList.toggle("hidden", !shouldShowChoices);
  if (shouldShowChoices) {
    nextState.wordOptions.forEach((word) => {
      const btn = document.createElement("button");
      btn.textContent = word;
      btn.addEventListener("click", () => socket.emit("word_chosen", { word }));
      wordChoicesBar.appendChild(btn);
    });
  }

  drawScene(false);
}

function sendChatOrGuess() {
  const text = messageInput.value.trim();
  if (!text) {
    return;
  }
  if (state.phase === "drawing" && state.drawerId !== state.selfId) {
    socket.emit("guess", { text });
  } else {
    socket.emit("chat", { text });
  }
  messageInput.value = "";
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const clientX = event.touches ? event.touches[0].clientX : event.clientX;
  const clientY = event.touches ? event.touches[0].clientY : event.clientY;
  return {
    x: ((clientX - rect.left) / rect.width) * canvas.width,
    y: ((clientY - rect.top) / rect.height) * canvas.height
  };
}

function startStroke(event) {
  if (!state.drawingEnabled) {
    return;
  }
  event.preventDefault();
  const point = getCanvasPoint(event);
  state.currentStroke = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    color: state.brushColor,
    size: state.brushSize,
    points: [point]
  };
  socket.emit("draw_start", {
    strokeId: state.currentStroke.id,
    color: state.currentStroke.color,
    size: state.currentStroke.size,
    x: point.x,
    y: point.y
  });
}

function extendStroke(event) {
  if (!state.currentStroke) {
    return;
  }
  event.preventDefault();
  const point = getCanvasPoint(event);
  state.currentStroke.points.push(point);
  socket.emit("draw_move", {
    strokeId: state.currentStroke.id,
    x: point.x,
    y: point.y
  });
  drawScene(true);
}

function endStroke() {
  if (!state.currentStroke) {
    return;
  }
  if (state.currentStroke.points.length > 1) {
    state.strokes.push(state.currentStroke);
    socket.emit("draw_end", { strokeId: state.currentStroke.id });
  }
  state.currentStroke = null;
  drawScene(false);
}

createPublicRoomBtn.addEventListener("click", () => {
  socket.emit("create_room", {
    hostName: getPlayerName(),
    settings: getSettings(),
    isPrivate: false
  });
});

createPrivateRoomBtn.addEventListener("click", () => {
  socket.emit("create_room", {
    hostName: getPlayerName(),
    settings: getSettings(),
    isPrivate: true
  });
});

joinRoomBtn.addEventListener("click", () => {
  socket.emit("join_room", {
    roomId: roomCodeInput.value.trim().toUpperCase(),
    playerName: getPlayerName()
  });
});

quickJoinBtn.addEventListener("click", () => {
  socket.emit("quick_join", {
    playerName: getPlayerName()
  });
});

startGameBtn.addEventListener("click", () => socket.emit("start_game"));
sendMessageBtn.addEventListener("click", sendChatOrGuess);
messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    sendChatOrGuess();
  }
});

brushColorInput.addEventListener("input", (event) => {
  state.brushColor = event.target.value;
});

brushSizeInput.addEventListener("input", (event) => {
  state.brushSize = Number(event.target.value);
});

undoBtn.addEventListener("click", () => socket.emit("draw_undo"));
clearBtn.addEventListener("click", () => socket.emit("canvas_clear"));

canvas.addEventListener("mousedown", startStroke);
canvas.addEventListener("mousemove", extendStroke);
window.addEventListener("mouseup", endStroke);
canvas.addEventListener("touchstart", startStroke, { passive: true });
canvas.addEventListener("touchmove", extendStroke, { passive: false });
window.addEventListener("touchend", endStroke);

socket.on("connect", () => {
  state.selfId = socket.id;
  connectionStatus.textContent = "Connected";
});

socket.on("disconnect", () => {
  connectionStatus.textContent = "Disconnected";
});

socket.on("room_created", ({ roomId }) => {
  roomCodeInput.value = roomId;
});

socket.on("game_state", (nextState) => {
  applyGameState(nextState);
});

socket.on("chat_message", (message) => {
  appendMessage(message.text, message.type || "chat", message.playerName || "");
});

socket.on("guess_result", ({ correct, playerName, points }) => {
  if (correct) {
    appendMessage(`${playerName} scored ${points} points`, "correct");
  }
});

socket.on("round_end", ({ word }) => {
  appendMessage(`Round over. The word was "${word}".`, "system");
});

socket.on("game_over", ({ winner }) => {
  if (winner) {
    appendMessage(`${winner.name} wins the game with ${winner.score} points.`, "correct");
  }
});

socket.on("draw_start", ({ strokeId, color, size, x, y }) => {
  state.currentStroke = {
    id: strokeId,
    color,
    size,
    points: [{ x, y }]
  };
});

socket.on("draw_move", ({ strokeId, x, y }) => {
  if (!state.currentStroke || state.currentStroke.id !== strokeId) {
    return;
  }
  state.currentStroke.points.push({ x, y });
  drawScene(true);
});

socket.on("draw_end", ({ strokeId }) => {
  if (!state.currentStroke || state.currentStroke.id !== strokeId) {
    return;
  }
  state.strokes.push(state.currentStroke);
  state.currentStroke = null;
  drawScene(false);
});

socket.on("redraw_canvas", (strokes) => {
  state.strokes = strokes;
  state.currentStroke = null;
  drawScene(false);
});

socket.on("canvas_clear", () => {
  state.strokes = [];
  state.currentStroke = null;
  drawScene(false);
});

socket.on("error_message", (message) => {
  alert(message);
});
