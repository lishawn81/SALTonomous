import "dotenv/config";
import express from "express";
import cors from "cors";
import cron from "node-cron";
import { router as taskRouter } from "./routes/tasks.js";
import { syncTickets } from "./services/jira.service.js";

const app = express();
const PORT = process.env.PORT ?? 3001;

app.use(cors({ origin: process.env.FRONTEND_URL ?? "http://localhost:5173" }));
app.use(express.json());

app.use("/api/tasks", taskRouter);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

cron.schedule("*/5 * * * *", async () => {
  try {
    const n = await syncTickets();
    if (n > 0) console.log(`Jira sync: ${n} new ticket(s)`);
  } catch (err) {
    console.error("Jira sync error:", err);
  }
});

app.listen(PORT, () => {
  console.log(`SALTonomous backend running on port ${PORT}`);
});
