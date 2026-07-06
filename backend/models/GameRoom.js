const Player = require("./Player");
const { shuffle, parseWordList } = require("../utils");

class GameRoom {
  constructor({ id, hostId, hostName, settings, isPrivate }) {
    this.id = id;
    this.isPrivate = isPrivate;
    this.settings = {
      maxPlayers: Math.max(2, Math.min(20, Number(settings.maxPlayers) || 8)),
      rounds: Math.max(1, Math.min(10, Number(settings.rounds) || 3)),
      drawTime: Math.max(15, Math.min(240, Number(settings.drawTime) || 80)),
      wordChoices: Math.max(1, Math.min(5, Number(settings.wordChoices) || 3)),
      hintCount: Math.max(0, Math.min(5, Number(settings.hintCount) || 2)),
      customWords: parseWordList(settings.customWords)
    };
    this.players = new Map();
    this.hostId = hostId;
    this.phase = "lobby";
    this.drawerOrder = [];
    this.drawerIndex = -1;
    this.currentRound = 0;
    this.currentWord = "";
    this.currentWordMasked = "";
    this.wordOptions = [];
    this.roundEndsAt = null;
    this.timer = null;
    this.hintTimers = [];
    this.strokes = [];
    this.activeStroke = null;
    this.turnToken = 0;
    this.chat = [];
    this.addPlayer(hostId, hostName, true);
  }

  addPlayer(id, name, isHost = false) {
    const player = new Player({ id, name, isHost });
    this.players.set(id, player);
    return player;
  }

  removePlayer(id) {
    const removedOrderIndex = this.drawerOrder.indexOf(id);
    if (removedOrderIndex !== -1) {
      this.drawerOrder.splice(removedOrderIndex, 1);
      if (removedOrderIndex <= this.drawerIndex) {
        this.drawerIndex -= 1;
      }
    }
    this.players.delete(id);
    if (this.hostId === id) {
      const nextHost = this.players.values().next().value;
      if (nextHost) {
        nextHost.isHost = true;
        this.hostId = nextHost.id;
      }
    }
  }

  getPlayerList() {
    return [...this.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      score: player.score,
      isHost: player.id === this.hostId,
      connected: player.connected,
      isReady: Boolean(player.isReady)
    }));
  }

  getPlayer(id) {
    return this.players.get(id);
  }

  canStart() {
    return this.phase === "lobby" && this.players.size >= 2 && [...this.players.values()].every((player) => player.isReady);
  }

  resetRoundState() {
    this.currentWord = "";
    this.currentWordMasked = "";
    this.wordOptions = [];
    this.roundEndsAt = null;
    this.clearTimers();
    this.strokes = [];
    this.activeStroke = null;
    for (const player of this.players.values()) {
      player.hasGuessedCorrectly = false;
      player.isReady = false;
    }
  }

  clearTimers() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.hintTimers.forEach((timerId) => clearTimeout(timerId));
    this.hintTimers = [];
  }

  startGame() {
    this.phase = "starting";
    this.currentRound = 1;
    this.drawerOrder = shuffle([...this.players.keys()]);
    this.drawerIndex = -1;
    for (const player of this.players.values()) {
      player.score = 0;
    }
    this.resetRoundState();
  }

  nextDrawer() {
    this.drawerIndex += 1;
    if (this.drawerIndex >= this.drawerOrder.length) {
      this.drawerIndex = 0;
      this.currentRound += 1;
    }
    return this.drawerOrder[this.drawerIndex];
  }

  getDrawerId() {
    if (this.drawerIndex < 0) {
      return null;
    }
    return this.drawerOrder[this.drawerIndex];
  }

  buildMaskedWord(revealedCount = 0) {
    const letters = this.currentWord.split("");
    const indices = letters
      .map((char, index) => ({ char, index }))
      .filter((item) => item.char !== " ");
    const revealable = indices.slice(0, revealedCount).map((item) => item.index);
    return letters
      .map((char, index) => {
        if (char === " ") {
          return " ";
        }
        return revealable.includes(index) ? char : "_";
      })
      .join(" ");
  }

  chooseWord(word) {
    this.currentWord = word.toLowerCase();
    this.currentWordMasked = this.buildMaskedWord(0);
    this.phase = "drawing";
    this.roundEndsAt = Date.now() + this.settings.drawTime * 1000;
    this.strokes = [];
    this.activeStroke = null;
    this.turnToken += 1;
  }

  finishGame() {
    this.clearTimers();
    this.phase = "game-over";
    this.roundEndsAt = null;
    this.currentWord = "";
    this.currentWordMasked = "";
    this.wordOptions = [];
    this.strokes = [];
    this.activeStroke = null;
    this.currentRound = Math.min(this.currentRound, this.settings.rounds);
  }

  getStateFor(playerId) {
    const drawerId = this.getDrawerId();
    const isDrawer = drawerId === playerId;
    return {
      roomId: this.id,
      phase: this.phase,
      isPrivate: this.isPrivate,
      settings: this.settings,
      hostId: this.hostId,
      players: this.getPlayerList(),
      round: this.currentRound,
      totalRounds: this.settings.rounds,
      drawerId,
      drawerName: drawerId ? this.getPlayer(drawerId)?.name : null,
      word: this.phase === "game-over" ? "" : isDrawer ? this.currentWord : this.currentWordMasked,
      wordLength: this.currentWord.length,
      wordOptions: isDrawer && this.phase === "word-selection" ? this.wordOptions : [],
      timeLeft: this.phase === "game-over" || !this.roundEndsAt ? null : Math.max(0, Math.ceil((this.roundEndsAt - Date.now()) / 1000)),
      strokes: this.strokes,
      chat: this.chat.slice(-25)
    };
  }
}

module.exports = GameRoom;
