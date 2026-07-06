const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const { Server } = require("socket.io");
const RoomManager = require("./services/RoomManager");
const setupGameFlow = require("./services/gameFlow");

function createServer() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);

  const distPath = path.join(__dirname, "..", "dist");
  const publicPath = path.join(__dirname, "..", "public");
  const staticPath = fs.existsSync(distPath) ? distPath : publicPath;

  app.use(express.static(staticPath));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/socket.io")) {
      next();
      return;
    }
    const indexPath = path.join(staticPath, "index.html");
    res.sendFile(indexPath);
  });

  const roomManager = new RoomManager();
  setupGameFlow({ io, roomManager });

  return { app, server, io, roomManager };
}

module.exports = createServer;
