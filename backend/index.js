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

  const candidateStaticPaths = [
    path.join(__dirname, "..", "dist"),
    path.join(__dirname, "..", "frontend", "dist"),
    path.join(__dirname, "..", "public")
  ];
  const staticPath = candidateStaticPaths.find((candidate) => fs.existsSync(candidate));
  const indexPath = staticPath ? path.join(staticPath, "index.html") : null;

  if (staticPath && fs.existsSync(indexPath)) {
    app.use(express.static(staticPath));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/socket.io")) {
        next();
        return;
      }
      res.sendFile(indexPath);
    });
  } else {
    app.get("*", (req, res) => {
      res.status(503).send("Frontend build not found. Run npm run build before starting the server.");
    });
  }

  const roomManager = new RoomManager();
  setupGameFlow({ io, roomManager });

  return { app, server, io, roomManager };
}

module.exports = createServer;
