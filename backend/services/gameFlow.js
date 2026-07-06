const { WORD_BANK } = require("../constants");
const { shuffle, sanitizeGuess } = require("../utils");

function setupGameFlow({ io, roomManager }) {
  function emitRoomState(room) {
    for (const player of room.players.values()) {
      io.to(player.id).emit("game_state", room.getStateFor(player.id));
    }
  }

  function sendSystemMessage(room, text) {
    room.chat.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      type: "system",
      text
    });
    io.to(room.id).emit("chat_message", {
      type: "system",
      text
    });
  }

  function scheduleRoundEnd(room) {
    room.clearTimers();
    const delay = Math.max(0, room.roundEndsAt - Date.now());
    room.timer = setTimeout(() => endRound(room.id, "time"), delay);
  }

  function scheduleHints(room) {
    const availableHintCount = room.settings.hintCount;
    if (!availableHintCount) {
      return;
    }
    const turnToken = room.turnToken;
    for (let index = 1; index <= availableHintCount; index += 1) {
      const second = Math.floor((room.settings.drawTime / (availableHintCount + 1)) * index);
      if (second <= 0 || second >= room.settings.drawTime) {
        continue;
      }
      const timerId = setTimeout(() => {
        const latestRoom = roomManager.getRoom(room.id);
        if (!latestRoom || latestRoom.phase !== "drawing" || latestRoom.turnToken !== turnToken) {
          return;
        }
        latestRoom.currentWordMasked = latestRoom.buildMaskedWord(index);
        emitRoomState(latestRoom);
      }, second * 1000);
      room.hintTimers.push(timerId);
    }
  }

  function startDrawingWithWord(room, word) {
    room.clearTimers();
    room.chooseWord(word);
    io.to(room.id).emit("canvas_clear");
    emitRoomState(room);
    scheduleRoundEnd(room);
    scheduleHints(room);
  }

  function beginNextTurn(roomId) {
    const room = roomManager.getRoom(roomId);
    if (!room) {
      return;
    }
    if (room.currentRound > room.settings.rounds) {
      room.finishGame();
      const leaderboard = room
        .getPlayerList()
        .sort((a, b) => b.score - a.score);
      emitRoomState(room);
      io.to(room.id).emit("game_over", {
        winner: leaderboard[0] || null,
        leaderboard
      });
      return;
    }

    room.resetRoundState();
    const drawerId = room.nextDrawer();
    if (room.currentRound > room.settings.rounds) {
      beginNextTurn(roomId);
      return;
    }
    room.phase = "word-selection";
    const availableWords = room.settings.customWords.length ? room.settings.customWords : WORD_BANK;
    room.wordOptions = shuffle(availableWords).slice(0, room.settings.wordChoices);
    io.to(drawerId).emit("round_start", {
      drawerId,
      wordOptions: room.wordOptions,
      drawTime: room.settings.drawTime
    });
    sendSystemMessage(room, `${room.getPlayer(drawerId)?.name} is choosing a word.`);
    emitRoomState(room);
    room.timer = setTimeout(() => {
      const latestRoom = roomManager.getRoom(roomId);
      if (!latestRoom || latestRoom.phase !== "word-selection") {
        return;
      }
      const fallbackWord = latestRoom.wordOptions[0];
      if (fallbackWord) {
        sendSystemMessage(latestRoom, `Time is up. "${fallbackWord}" was picked automatically.`);
        startDrawingWithWord(latestRoom, fallbackWord);
      }
    }, 15000);
  }

  function endRound(roomId, reason) {
    const room = roomManager.getRoom(roomId);
    if (!room) {
      return;
    }
    room.clearTimers();
    const nextDrawerPreviewIndex = (room.drawerIndex + 1) % Math.max(1, room.drawerOrder.length);
    room.phase = "round-end";
    io.to(room.id).emit("round_end", {
      reason,
      word: room.currentWord,
      scores: room.getPlayerList(),
      nextDrawer: room.drawerOrder[nextDrawerPreviewIndex]
    });
    emitRoomState(room);
    setTimeout(() => {
      const latestRoom = roomManager.getRoom(roomId);
      if (!latestRoom) {
        return;
      }
      if (latestRoom.currentRound >= latestRoom.settings.rounds && latestRoom.drawerIndex === latestRoom.drawerOrder.length - 1) {
        latestRoom.currentRound += 1;
      }
      beginNextTurn(roomId);
    }, 4000);
  }

  function joinRoom(socket, room, playerName) {
    if (room.players.size >= room.settings.maxPlayers) {
      socket.emit("error_message", "Room is full.");
      return;
    }
    const player = room.addPlayer(socket.id, playerName);
    socket.join(room.id);
    socket.data.roomId = room.id;
    socket.data.playerName = player.name;
    io.to(room.id).emit("player_joined", {
      player: { id: player.id, name: player.name },
      players: room.getPlayerList()
    });
    sendSystemMessage(room, `${player.name} joined the room.`);
    emitRoomState(room);
  }

  function finishGameDueToTooFewPlayers(room) {
    room.finishGame();
    const leaderboard = room
      .getPlayerList()
      .sort((a, b) => b.score - a.score);
    emitRoomState(room);
    io.to(room.id).emit("game_over", {
      winner: leaderboard[0] || null,
      leaderboard
    });
  }

  io.on("connection", (socket) => {
    socket.on("list_public_rooms", () => {
      socket.emit("public_rooms", roomManager.listPublicRooms());
    });

    socket.on("create_room", ({ hostName, settings, isPrivate }) => {
      const safeName = String(hostName || "").trim().slice(0, 20) || "Host";
      const room = roomManager.createRoom({
        hostId: socket.id,
        hostName: safeName,
        settings: settings || {},
        isPrivate: Boolean(isPrivate)
      });
      socket.join(room.id);
      socket.data.roomId = room.id;
      socket.data.playerName = safeName;
      sendSystemMessage(room, `${safeName} created the room.`);
      socket.emit("room_created", { roomId: room.id });
      emitRoomState(room);
    });

    socket.on("quick_join", ({ playerName }) => {
      const room = roomManager.findJoinablePublicRoom();
      if (!room) {
        socket.emit("error_message", "No public room is available right now.");
        return;
      }
      joinRoom(socket, room, String(playerName || "").trim().slice(0, 20) || "Player");
    });

    socket.on("join_room", ({ roomId, playerName }) => {
      const room = roomManager.getRoom(String(roomId || "").trim().toUpperCase());
      if (!room) {
        socket.emit("error_message", "Room not found.");
        return;
      }
      if (room.phase !== "lobby") {
        socket.emit("error_message", "Game already started in this room.");
        return;
      }
      joinRoom(socket, room, String(playerName || "").trim().slice(0, 20) || "Player");
    });

    socket.on("start_game", () => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room) {
        return;
      }
      if (room.hostId !== socket.id) {
        socket.emit("error_message", "Only the host can start the game.");
        return;
      }
      if (!room.canStart()) {
        socket.emit("error_message", "At least 2 players must join and everyone must be ready.");
        return;
      }
      room.startGame();
      beginNextTurn(room.id);
    });

    socket.on("toggle_ready", () => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.phase !== "lobby") {
        return;
      }
      const player = room.getPlayer(socket.id);
      if (!player) {
        return;
      }
      player.isReady = !player.isReady;
      emitRoomState(room);
    });

    socket.on("word_chosen", ({ word }) => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.phase !== "word-selection") {
        return;
      }
      if (room.getDrawerId() !== socket.id) {
        return;
      }
      if (!room.wordOptions.includes(word)) {
        return;
      }
      startDrawingWithWord(room, word);
    });

    socket.on("draw_start", (payload) => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.phase !== "drawing") {
        return;
      }
      if (room.getDrawerId() !== socket.id) {
        return;
      }
      room.activeStroke = {
        id: payload.strokeId,
        color: payload.color,
        size: payload.size,
        isEraser: Boolean(payload.isEraser),
        points: [{ x: payload.x, y: payload.y }]
      };
      socket.to(room.id).emit("draw_start", payload);
    });

    socket.on("draw_move", (payload) => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.phase !== "drawing") {
        return;
      }
      if (room.getDrawerId() !== socket.id || !room.activeStroke) {
        return;
      }
      if (room.activeStroke.id !== payload.strokeId) {
        return;
      }
      room.activeStroke.points.push({ x: payload.x, y: payload.y });
      socket.to(room.id).emit("draw_move", payload);
    });

    socket.on("draw_end", ({ strokeId }) => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.phase !== "drawing") {
        return;
      }
      if (room.getDrawerId() !== socket.id || !room.activeStroke) {
        return;
      }
      if (room.activeStroke.id !== strokeId) {
        return;
      }
      room.strokes.push(room.activeStroke);
      room.activeStroke = null;
      socket.to(room.id).emit("draw_end", { strokeId });
    });

    socket.on("canvas_clear", () => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.getDrawerId() !== socket.id) {
        return;
      }
      room.strokes = [];
      room.activeStroke = null;
      io.to(room.id).emit("canvas_clear");
    });

    socket.on("draw_undo", () => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.getDrawerId() !== socket.id) {
        return;
      }
      room.strokes.pop();
      io.to(room.id).emit("redraw_canvas", room.strokes);
    });

    socket.on("guess", ({ text }) => {
      const room = roomManager.getRoom(socket.data.roomId);
      if (!room || room.phase !== "drawing") {
        return;
      }
      const player = room.getPlayer(socket.id);
      if (!player || room.getDrawerId() === socket.id || player.hasGuessedCorrectly) {
        return;
      }

      const rawText = String(text || "").trim().slice(0, 60);
      if (!rawText) {
        return;
      }

      const correct = sanitizeGuess(rawText) === sanitizeGuess(room.currentWord);
      if (correct) {
        player.hasGuessedCorrectly = true;
        const guessersBefore = [...room.players.values()].filter((item) => item.hasGuessedCorrectly).length - 1;
        const points = Math.max(40, 120 - guessersBefore * 15);
        player.score += points;
        const drawer = room.getPlayer(room.getDrawerId());
        if (drawer) {
          drawer.score += 25;
        }
        io.to(room.id).emit("guess_result", {
          correct: true,
          playerId: player.id,
          playerName: player.name,
          points
        });
        sendSystemMessage(room, `${player.name} guessed the word.`);
        emitRoomState(room);

        const allGuessersDone = [...room.players.values()]
          .filter((item) => item.id !== room.getDrawerId())
          .every((item) => item.hasGuessedCorrectly);

        if (allGuessersDone) {
          endRound(room.id, "guessed");
        }
        return;
      }

      room.chat.push({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        type: "guess",
        playerId: player.id,
        playerName: player.name,
        text: rawText
      });
      io.to(room.id).emit("chat_message", {
        type: "guess",
        playerId: player.id,
        playerName: player.name,
        text: rawText
      });
    });

    socket.on("chat", ({ text }) => {
      const room = roomManager.getRoom(socket.data.roomId);
      const player = room?.getPlayer(socket.id);
      if (!room || !player) {
        return;
      }
      const rawText = String(text || "").trim().slice(0, 120);
      if (!rawText) {
        return;
      }
      room.chat.push({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        type: "chat",
        playerId: player.id,
        playerName: player.name,
        text: rawText
      });
      io.to(room.id).emit("chat_message", {
        type: "chat",
        playerId: player.id,
        playerName: player.name,
        text: rawText
      });
    });

    socket.on("disconnect", () => {
      const { roomId } = socket.data;
      if (!roomId) {
        return;
      }
      const room = roomManager.getRoom(roomId);
      if (!room) {
        return;
      }
      const player = room.getPlayer(socket.id);
      if (!player) {
        return;
      }

      const wasDrawer = room.getDrawerId() === socket.id;
      const playerName = player.name;
      room.removePlayer(socket.id);
      socket.leave(room.id);

      if (room.players.size === 0) {
        roomManager.deleteRoom(room.id);
        return;
      }

      sendSystemMessage(room, `${playerName} left the room.`);

      if (room.phase !== "lobby" && room.players.size < 2) {
        finishGameDueToTooFewPlayers(room);
        return;
      }

      if (room.phase !== "lobby" && wasDrawer) {
        endRound(room.id, "drawer-left");
        return;
      }

      emitRoomState(room);
    });
  });

  return {
    emitRoomState,
    beginNextTurn
  };
}

module.exports = setupGameFlow;
