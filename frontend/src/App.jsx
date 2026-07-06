import React, { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";

const socket = io();

const initialSettings = {
  maxPlayers: 8,
  rounds: 3,
  drawTime: 80,
  wordChoices: 3,
  hintCount: 2
};

function drawStroke(ctx, stroke) {
  if (!stroke?.points || stroke.points.length < 2) {
    return;
  }
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.globalCompositeOperation = stroke.isEraser ? "destination-out" : "source-over";
  ctx.beginPath();
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
  for (let i = 1; i < stroke.points.length; i += 1) {
    ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

export default function App() {
  const [selfId, setSelfId] = useState(null);
  const [playerName, setPlayerName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [settings, setSettings] = useState(initialSettings);
  const [connectionLabel, setConnectionLabel] = useState("Connecting...");
  const [roomState, setRoomState] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");
  const [brushColor, setBrushColor] = useState("#f97316");
  const [brushSize, setBrushSize] = useState(4);
  const [brushMode, setBrushMode] = useState("pen");
  const [customWords, setCustomWords] = useState("apple, banana, tiger");
  const [publicRooms, setPublicRooms] = useState([]);
  const [activeStroke, setActiveStroke] = useState(null);
  const [localStrokes, setLocalStrokes] = useState([]);
  const [timeLeft, setTimeLeft] = useState(null);
  const canvasRef = useRef(null);
  const countdownRef = useRef(null);
  const activeStrokeRef = useRef(null);
  const previousPhaseRef = useRef(null);

  const sortedPlayers = useMemo(() => {
    return [...(roomState?.players || [])].sort((a, b) => b.score - a.score);
  }, [roomState]);

  const isDrawer = roomState?.drawerId === selfId;
  const isGameOver = roomState?.phase === "game-over";
  const winner = isGameOver ? sortedPlayers[0] : null;
  const canDraw = isDrawer && roomState?.phase === "drawing";
  const canStart = selfId && roomState?.hostId === selfId && roomState?.phase === "lobby";
  const canToggleReady = roomState?.phase === "lobby";
  const myPlayer = roomState?.players?.find((player) => player.id === selfId);
  useEffect(() => {
    activeStrokeRef.current = activeStroke;
  }, [activeStroke]);

  useEffect(() => {
    socket.on("connect", () => {
      setSelfId(socket.id);
      setConnectionLabel("Connected");
    });

    socket.on("disconnect", () => {
      setConnectionLabel("Disconnected");
    });

    socket.on("room_created", ({ roomId }) => {
      setRoomCode(roomId);
    });

    socket.on("game_state", (nextState) => {
      const previousPhase = previousPhaseRef.current;
      previousPhaseRef.current = nextState.phase;
      setRoomState(nextState);
      setMessages(nextState.chat || []);
      setActiveStroke(null);
      setTimeLeft(nextState.timeLeft ?? null);
      if (previousPhase === "lobby" && nextState.phase !== "lobby") {
        setLocalStrokes([]);
      }
    });

    socket.on("chat_message", (message) => {
      setMessages((current) => [...current, message]);
    });

    socket.on("guess_result", ({ correct, playerName: guessedPlayer, points }) => {
      if (correct) {
        setMessages((current) => [
          ...current,
          { type: "correct", text: `${guessedPlayer} scored ${points} points` }
        ]);
      }
    });

    socket.on("round_end", ({ word }) => {
      setMessages((current) => [...current, { type: "system", text: `Round over. The word was "${word}".` }]);
    });

    socket.on("game_over", ({ winner }) => {
      if (winner) {
        setMessages((current) => [
          ...current,
          { type: "correct", text: `${winner.name} wins the game with ${winner.score} points.` }
        ]);
      }
    });

    socket.on("draw_start", ({ strokeId, color, size, isEraser, x, y }) => {
      setActiveStroke({
        id: strokeId,
        color,
        size,
        isEraser,
        points: [{ x, y }]
      });
    });

    socket.on("draw_move", ({ strokeId, x, y }) => {
      setActiveStroke((current) => {
        if (!current || current.id !== strokeId) {
          return current;
        }
        return {
          ...current,
          points: [...current.points, { x, y }]
        };
      });
    });

    socket.on("draw_end", ({ strokeId }) => {
      setRoomState((current) => {
        if (!current || !activeStrokeRef.current || activeStrokeRef.current.id !== strokeId) {
          return current;
        }
        return {
          ...current,
          strokes: [...(current.strokes || []), activeStrokeRef.current]
        };
      });
      setActiveStroke(null);
    });

    socket.on("redraw_canvas", (strokes) => {
      setRoomState((current) => (current ? { ...current, strokes } : current));
      setActiveStroke(null);
    });

    socket.on("canvas_clear", () => {
      setRoomState((current) => (current ? { ...current, strokes: [] } : current));
      setActiveStroke(null);
    });

    socket.on("error_message", (message) => {
      window.alert(message);
    });

    socket.on("public_rooms", (rooms) => {
      setPublicRooms(Array.isArray(rooms) ? rooms : []);
    });

    return () => {
      socket.removeAllListeners();
    };
  }, []);

  useEffect(() => {
    if (countdownRef.current) {
      window.clearInterval(countdownRef.current);
      countdownRef.current = null;
    }

    if (timeLeft === null) {
      return undefined;
    }

    countdownRef.current = window.setInterval(() => {
      setTimeLeft((current) => {
        if (current === null || current <= 0) {
          if (countdownRef.current) {
            window.clearInterval(countdownRef.current);
            countdownRef.current = null;
          }
          return 0;
        }
        return current - 1;
      });
    }, 1000);

    return () => {
      if (countdownRef.current) {
        window.clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
    };
  }, [timeLeft]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    (roomState?.strokes || []).forEach((stroke) => drawStroke(ctx, stroke));
    localStrokes.forEach((stroke) => drawStroke(ctx, stroke));
    if (activeStroke) {
      drawStroke(ctx, activeStroke);
    }
  }, [roomState, localStrokes, activeStroke]);

  function updateSetting(key, value) {
    setSettings((current) => ({
      ...current,
      [key]: Number(value)
    }));
  }

  function safeName() {
    return playerName.trim() || "Player";
  }

  function createRoom(isPrivate) {
    socket.emit("create_room", {
      hostName: safeName(),
      settings: {
        ...settings,
        customWords
      },
      isPrivate
    });
  }

  function refreshPublicRooms() {
    socket.emit("list_public_rooms");
  }

  function toggleReady() {
    socket.emit("toggle_ready");
  }

  function sendChatOrGuess() {
    const text = messageInput.trim();
    if (!text) {
      return;
    }
    if (roomState?.phase === "drawing" && !isDrawer) {
      socket.emit("guess", { text });
    } else {
      socket.emit("chat", { text });
    }
    setMessageInput("");
  }

  function getCanvasPoint(event) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height
    };
  }

  function startStroke(event) {
    const canPracticeDraw = roomState?.phase === "lobby";
    if (!canDraw && !canPracticeDraw) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = getCanvasPoint(event);
    const stroke = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      color: brushColor,
      size: brushSize,
      isEraser: brushMode === "eraser",
      points: [point],
      scope: canDraw ? "shared" : "local"
    };
    setActiveStroke(stroke);
    if (stroke.scope === "shared") {
      socket.emit("draw_start", {
        strokeId: stroke.id,
        color: stroke.color,
        size: stroke.size,
        isEraser: stroke.isEraser,
        x: point.x,
        y: point.y
      });
    }
  }

  function moveStroke(event) {
    if (!activeStroke || (!canDraw && activeStroke.scope !== "local")) {
      return;
    }
    event.preventDefault();
    const point = getCanvasPoint(event);
    setActiveStroke((current) => {
      if (!current) {
        return current;
      }
      return {
        ...current,
        points: [...current.points, point]
      };
    });
    if (activeStroke.scope === "shared") {
      socket.emit("draw_move", {
        strokeId: activeStroke.id,
        x: point.x,
        y: point.y
      });
    }
  }

  function endStroke() {
    if (!activeStroke) {
      return;
    }
    if (activeStroke.points.length > 1) {
      if (activeStroke.scope === "shared" && canDraw) {
        setRoomState((current) =>
          current
            ? {
                ...current,
                strokes: [...(current.strokes || []), activeStroke]
              }
            : current
        );
        socket.emit("draw_end", { strokeId: activeStroke.id });
      }
      if (activeStroke.scope === "local") {
        setLocalStrokes((current) => [...current, activeStroke]);
      }
    }
    setActiveStroke(null);
  }

  function clearBoard() {
    if (canDraw) {
      socket.emit("canvas_clear");
      return;
    }
    if (roomState?.phase === "lobby") {
      setLocalStrokes([]);
    }
  }

  function undoStroke() {
    if (canDraw) {
      socket.emit("draw_undo");
      return;
    }
    if (roomState?.phase === "lobby") {
      setLocalStrokes((current) => current.slice(0, -1));
    }
  }

  return (
    <div className="shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Realtime Multiplayer Drawing Game</p>
          <h1>Scribble Sprint</h1>
          <p className="subcopy">
            Create a room, invite friends, draw the word, and race to the top of the leaderboard.
          </p>
        </div>
        <div className="pill">{connectionLabel}</div>
      </header>

      {!roomState ? (
        <section className="card card-auth">
          <h2>Join the chaos</h2>
          <label>
            Your name
            <input value={playerName} onChange={(event) => setPlayerName(event.target.value)} maxLength={20} placeholder="Enter your name" />
          </label>

          <div className="settings-grid">
            <label>
              Max players
              <input type="number" min="2" max="20" value={settings.maxPlayers} onChange={(event) => updateSetting("maxPlayers", event.target.value)} />
            </label>
            <label>
              Rounds
              <input type="number" min="1" max="10" value={settings.rounds} onChange={(event) => updateSetting("rounds", event.target.value)} />
            </label>
            <label>
              Draw time
              <input type="number" min="15" max="240" value={settings.drawTime} onChange={(event) => updateSetting("drawTime", event.target.value)} />
            </label>
            <label>
              Word choices
              <input type="number" min="1" max="5" value={settings.wordChoices} onChange={(event) => updateSetting("wordChoices", event.target.value)} />
            </label>
            <label>
              Hints
              <input type="number" min="0" max="5" value={settings.hintCount} onChange={(event) => updateSetting("hintCount", event.target.value)} />
            </label>
          </div>

          <div className="actions">
            <button onClick={() => createRoom(false)}>Create Public Room</button>
            <button className="secondary" onClick={() => createRoom(true)}>Create Private Room</button>
          </div>

          <div className="join-bar">
            <input value={roomCode} onChange={(event) => setRoomCode(event.target.value.toUpperCase())} maxLength={6} placeholder="Room code" />
            <button onClick={() => socket.emit("join_room", { roomId: roomCode.trim().toUpperCase(), playerName: safeName() })}>Join Room</button>
            <button className="ghost" onClick={() => socket.emit("quick_join", { playerName: safeName() })}>Quick Join</button>
          </div>

          <section className="public-rooms">
            <div className="panel-head">
              <h3>Public Rooms</h3>
              <button className="ghost" onClick={refreshPublicRooms}>Refresh</button>
            </div>
            <div className="room-grid">
              {publicRooms.length ? publicRooms.map((room) => (
                <button
                  key={room.roomId}
                  className="room-card"
                  onClick={() => socket.emit("join_room", { roomId: room.roomId, playerName: safeName() })}
                >
                  <strong>{room.roomId}</strong>
                  <span>{room.players}/{room.maxPlayers} players</span>
                  <span>{room.rounds} rounds</span>
                  <span>{room.drawTime}s draw time</span>
                </button>
              )) : (
                <div className="subcopy">No public rooms right now. Create one or use Quick Join.</div>
              )}
            </div>
          </section>
        </section>
      ) : (
        <section className="game">
          <div className="topbar">
            <div className="room-meta">
              <div className="meta-box">
                <span>Room</span>
                <strong>{roomState.roomId}</strong>
              </div>
              <div className="meta-box">
                <span>Round</span>
                <strong>{Math.min(roomState.round, roomState.totalRounds)}/{roomState.totalRounds}</strong>
              </div>
              <div className="meta-box">
                <span>{isGameOver ? "Winner" : "Drawer"}</span>
                <strong>{isGameOver ? winner?.name || "-" : roomState.drawerName || "-"}</strong>
              </div>
            </div>
            <div className="word-box">
              <span>{roomState.phase.replace("-", " ")}</span>
              <h2>{isGameOver ? `${winner?.name || "Player"} wins` : roomState.word || "Waiting..."}</h2>
              <p>{isGameOver ? "Final leaderboard is ready" : timeLeft !== null ? `${timeLeft}s left` : "Waiting"}</p>
              {isDrawer && roomState.wordOptions?.length ? (
                <div className="word-choices compact">
                  {roomState.wordOptions.map((word) => (
                    <button key={word} onClick={() => socket.emit("word_chosen", { word })}>
                      {word}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="main-grid">
            <aside className="card side-panel">
              <div className="panel-head">
                <h3>Players</h3>
                {canStart ? <button onClick={() => socket.emit("start_game")}>Start Game</button> : null}
              </div>
              <div className="players-list">
                {sortedPlayers.map((player) => (
                  <div className="player-card" key={player.id}>
                    <strong>
                      {player.name}
                      {player.id === selfId ? " (You)" : ""}
                    </strong>
                    <span>{player.isHost ? "Host" : "Player"}</span>
                    <span>{player.isReady ? "Ready" : "Not ready"}</span>
                    <span className="score">{player.score} pts</span>
                  </div>
                ))}
              </div>
              {canToggleReady ? (
                <button className="ghost" onClick={toggleReady}>
                  {myPlayer?.isReady ? "Unready" : "Ready Up"}
                </button>
              ) : null}
            </aside>

            <section className="card canvas-card">
              {isGameOver ? (
                <div className="game-over-panel">
                  <h2>{winner?.name || "Player"} wins the game</h2>
                  <div className="final-board">
                    {sortedPlayers.map((player, index) => (
                      <div className="final-row" key={player.id}>
                        <span>#{index + 1}</span>
                        <strong>{player.name}</strong>
                        <span>{player.score} pts</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="toolbar">
                    <input type="color" value={brushColor} onChange={(event) => setBrushColor(event.target.value)} disabled={!canDraw && roomState?.phase !== "lobby"} />
                    <input type="range" min="2" max="16" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} disabled={!canDraw && roomState?.phase !== "lobby"} />
                    <button type="button" className={brushMode === "pen" ? "active" : "ghost"} onClick={() => setBrushMode("pen")} disabled={!canDraw && roomState?.phase !== "lobby"}>
                      Pen
                    </button>
                    <button type="button" className={brushMode === "eraser" ? "active" : "ghost"} onClick={() => setBrushMode("eraser")} disabled={!canDraw && roomState?.phase !== "lobby"}>
                      Eraser
                    </button>
                    <button type="button" onClick={undoStroke} disabled={!canDraw && roomState?.phase !== "lobby"}>Undo</button>
                    <button type="button" onClick={clearBoard} disabled={!canDraw && roomState?.phase !== "lobby"}>Clear</button>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width="900"
                    height="520"
                    onPointerDown={startStroke}
                    onPointerMove={moveStroke}
                    onPointerUp={endStroke}
                    onPointerCancel={endStroke}
                    onPointerLeave={endStroke}
                  />
                </>
              )}
              {isDrawer && roomState.wordOptions?.length && roomState.phase !== "word-selection" ? (
                <div className="word-choices">
                  {roomState.wordOptions.map((word) => (
                    <button key={word} onClick={() => socket.emit("word_chosen", { word })}>
                      {word}
                    </button>
                  ))}
                </div>
              ) : null}
            </section>

            <aside className="card chat-card">
              <h3>Chat & Guesses</h3>
              <div className="messages">
                {messages.map((message, index) => (
                  <div className={`message ${message.type || "chat"}`} key={`${message.id || message.text}-${index}`}>
                    {message.playerName ? <strong>{message.playerName}</strong> : null}
                    <div>{message.text}</div>
                  </div>
                ))}
              </div>
              <div className="chat-entry">
                <input
                  value={messageInput}
                  onChange={(event) => setMessageInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      sendChatOrGuess();
                    }
                  }}
                  placeholder="Type your guess or message"
                />
                <button onClick={sendChatOrGuess}>Send</button>
              </div>
            </aside>

          </div>

          {roomState.phase === "lobby" ? (
            <section className="card" style={{ marginTop: "18px" }}>
              <h3>Custom Word List</h3>
              <p className="subcopy">Optional. Separate words with commas or new lines. If filled, these words will be used for the round choices.</p>
              <textarea
                rows="4"
                value={customWords}
                onChange={(event) => setCustomWords(event.target.value)}
                placeholder="apple, banana, tiger"
              />
            </section>
          ) : null}
        </section>
      )}
    </div>
  );
}
