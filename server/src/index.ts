import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import { initDb } from "./db.js";
import { loadEnv } from "./env.js";
import { adminRouter } from "./admin.js";
import { analyticsRouter } from "./analyticsRouter.js";
import { authRouter } from "./auth.js";
import { coursesRouter } from "./courses.js";
import { profilesRouter } from "./profiles.js";
import { wordsRouter } from "./routes.js";
import { sharesRouter } from "./shares.js";
import { teacherRouter } from "./teacher.js";

loadEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set("trust proxy", 1);
const port = Number(process.env.PORT) || 4000;
const clientDist = path.join(__dirname, "..", "..", "client", "dist");

app.use(cors({ origin: true, credentials: true }));
app.use((req, _res, next) => {
  if (req.method === "GET" || req.method === "HEAD") {
    delete req.headers["content-type"];
  }
  next();
});
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/analytics", analyticsRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/teacher", teacherRouter);
app.use("/api/profiles", profilesRouter);
app.use("/api/courses", coursesRouter);
app.use("/api/words", wordsRouter);
app.use("/api/shares", sharesRouter);

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) {
      next();
      return;
    }
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: "Internal server error" });
});

async function initDbWithRetry(attempts = 3) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await initDb();
    } catch (error) {
      console.error(`Database init failed (${attempt}/${attempts})`, error);
      if (attempt === attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  throw new Error("Database is not initialised");
}

const db = await initDbWithRetry();
app.listen(port, "0.0.0.0", () => {
  console.log(`Vocabulary Coach on http://0.0.0.0:${port} (${db.engine})`);
});
