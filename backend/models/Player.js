class Player {
  constructor({ id, name, isHost = false }) {
    this.id = id;
    this.name = name;
    this.isHost = isHost;
    this.score = 0;
    this.hasGuessedCorrectly = false;
    this.connected = true;
    this.isReady = false;
  }
}

module.exports = Player;
