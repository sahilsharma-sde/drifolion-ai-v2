import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";

import authRoutes from "./routes/auth.routes";
import chatRoutes from "./routes/chat.routes";
import conversationRoutes from "./routes/conversation.routes";
import messageRoutes from "./routes/message.routes";
import documentRoutes from "./routes/document.routes";
import ragRoutes from "./routes/rag.route";
import { pingVectorStore } from "./rag/vectorstore";
import { isEmbeddingsReady } from "./services/warmup";
import { notFoundHandler, errorHandler } from "./middleware/error.middleware";

const app = express();

// Support a comma-separated list of allowed origins, e.g.
// FRONTEND_URL="http://localhost:5173,https://nexus-ai.vercel.app"
const allowedOrigins = (
  process.env.FRONTEND_URL || "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim());

app.set("trust proxy", 1); // needed on Render/Railway for correct rate-limit IPs

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      // allow non-browser requests (curl, server-to-server) with no origin
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  }),
);

// gzip JSON and text responses. The chat stream is excluded: compression
// buffers output, which would make answers arrive in one lump at the end.
app.use(
  compression({
    filter: (req, res) =>
      !req.path.startsWith("/api/chat") && compression.filter(req, res),
  }),
);

app.use(express.json({ limit: "2mb" }));

// Basic global rate limit as a safety net against abuse/DoS
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

app.get("/api/health", (_req, res) => {
  res.json({ success: true, status: "ok", timestamp: new Date().toISOString() });
});

// Readiness: is everything the app depends on reachable? A monitor calling
// this every ~10 minutes (see SETUP_AND_DEPLOYMENT.md) also keeps Render
// awake and counts as activity for the free MongoDB / Qdrant clusters.
app.get("/api/ready", async (_req, res) => {
  const checks: Record<string, string> = {};

  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      throw new Error("not connected");
    }
    await mongoose.connection.db.admin().ping();
    checks.mongo = "ok";
  } catch {
    checks.mongo = "down";
  }

  try {
    await pingVectorStore();
    checks.vectorStore = "ok";
  } catch {
    checks.vectorStore = "down";
  }

  checks.embeddings = isEmbeddingsReady() ? "ready" : "warming";

  const healthy = checks.mongo === "ok" && checks.vectorStore === "ok";

  res.status(healthy ? 200 : 503).json({ success: healthy, checks });
});

app.use("/api/auth", authRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/rag", ragRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
