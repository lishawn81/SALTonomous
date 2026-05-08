import { Router } from "express";
import { db } from "../db/index.js";
import { tasks, taskLogs } from "../db/schema.js";
import { eq, desc } from "drizzle-orm";
import { addSseClient, removeSseClient } from "../sse.js";
import { processSingleTicket } from "../services/orchestrator.js";
import type { TaskType } from "../types/index.js";

export const router = Router();

router.get("/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const clientId = addSseClient(res);

  db.select()
    .from(tasks)
    .orderBy(desc(tasks.createdAt))
    .then((all) => {
      res.write(`event: init\ndata: ${JSON.stringify(all)}\n\n`);
    })
    .catch(() => {});

  req.on("close", () => removeSseClient(clientId));
});

router.get("/", async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const offset = Number(req.query.offset) || 0;
  const all = await db
    .select()
    .from(tasks)
    .orderBy(desc(tasks.createdAt))
    .limit(limit)
    .offset(offset);
  res.json({ tasks: all, limit, offset });
});

router.get("/:id", async (req, res) => {
  const { id } = req.params;
  const [task] = await db
    .select()
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);

  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  const logs = await db
    .select()
    .from(taskLogs)
    .where(eq(taskLogs.taskId, id))
    .orderBy(desc(taskLogs.createdAt));

  res.json({ ...task, logs });
});

router.patch("/:id", async (req, res) => {
  const { id } = req.params;
  const { taskType, trigger } = req.body as {
    taskType?: TaskType;
    trigger?: boolean;
  };

  const [task] = await db
    .select({ id: tasks.id, status: tasks.status })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);

  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  if (taskType) {
    await db.update(tasks).set({ taskType }).where(eq(tasks.id, id));
  }

  if (trigger && task.status !== "IN_PROGRESS") {
    processSingleTicket(id, taskType).catch((err: unknown) => {
      console.error(`Task ${id} failed:`, err);
    });
  }

  res.json({ ok: true });
});

router.post("/:id/start", async (req, res) => {
  const { id } = req.params;
  const { taskType } = req.body as { taskType?: TaskType };

  const [task] = await db
    .select({ id: tasks.id, status: tasks.status })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);

  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return;
  }

  if (task.status === "IN_PROGRESS") {
    res.status(409).json({ error: "Task is already running" });
    return;
  }

  processSingleTicket(id, taskType).catch((err: unknown) => {
    console.error(`Task ${id} failed:`, err);
  });

  res.json({ ok: true, message: "Task started" });
});

router.get("/:id/logs", async (req, res) => {
  const { id } = req.params;
  const logs = await db
    .select()
    .from(taskLogs)
    .where(eq(taskLogs.taskId, id))
    .orderBy(desc(taskLogs.createdAt));

  res.json(logs);
});
