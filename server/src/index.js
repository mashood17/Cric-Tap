import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import { connectDB } from "./config/db.js";
import matchRoutes from "./routes/match.routes.js";
import { initSocket } from "../../client/src/socket/index.js";

const app    = express();
const server = http.createServer(app);

app.use(cors({ origin: process.env.CLIENT_URL ?? "http://localhost:5173" }));
app.use(express.json());

app.use("/api/match", matchRoutes);

app.get("/health", (_, res) => res.json({ ok: true }));

initSocket(server);

const PORT = process.env.PORT ?? 3001;

connectDB().then(() => {
  server.listen(PORT, () => console.log(`Server running on ${PORT}`));
});