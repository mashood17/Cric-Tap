import { Server } from "socket.io";
import { registerHandlers } from "./handlers.js";

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL ?? "http://localhost:5173",
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket) => {
    registerHandlers(io, socket);
  });

  return io;
}