const GameRoom = require("../models/GameRoom");
const { createCode } = require("../utils");

class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  createRoom({ hostId, hostName, settings, isPrivate }) {
    let id = createCode();
    while (this.rooms.has(id)) {
      id = createCode();
    }
    const room = new GameRoom({ id, hostId, hostName, settings, isPrivate });
    this.rooms.set(id, room);
    return room;
  }

  getRoom(id) {
    return this.rooms.get(id);
  }

  deleteRoom(id) {
    const room = this.rooms.get(id);
    if (room) {
      room.clearTimers();
    }
    this.rooms.delete(id);
  }

  findJoinablePublicRoom() {
    return [...this.rooms.values()].find(
      (room) => !room.isPrivate && room.phase === "lobby" && room.players.size < room.settings.maxPlayers
    );
  }

  listPublicRooms() {
    return [...this.rooms.values()]
      .filter((room) => !room.isPrivate && room.phase === "lobby")
      .map((room) => ({
        roomId: room.id,
        players: room.players.size,
        maxPlayers: room.settings.maxPlayers,
        rounds: room.settings.rounds,
        drawTime: room.settings.drawTime
      }));
  }
}

module.exports = RoomManager;
