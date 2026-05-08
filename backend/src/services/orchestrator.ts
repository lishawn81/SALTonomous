import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import type { FunctionDeclarationsTool, Part } from "@google/generative-ai";
import { IncomingWebhook } from "@slack/webhook";
import { db } from "../db/index.js";
import { tasks, taskLogs } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { broadcast } from "../sse.js";
import { runCommand, runClaude, BASE_CONTEXT, IMAGE_ACQUISITION_PROMPT, SALT_UPLOAD_PROMPT } from "./terminal.service.js";
import type { TaskType } from "../types/index.js";

const inProgress = new Set<string>();

const AGENT_TOOLS: FunctionDeclarationsTool[] = [
  {
    functionDeclarations: [
      {
        name: "run_command",
        description:
          "Execute a shell command in the automation workspace directory. Use for running scripts, checking files, and interacting with the system.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            command: {
              type: SchemaType.STRING,
              description:
                "The shell command to execute (e.g. 'ls -la', 'python script.py arg1')",
            },
          },
          required: ["command"],
        },
      },
      {
        name: "run_claude",
        description:
          "Run the Claude CLI for AI-assisted sub-tasks: complex analysis, code generation, or natural-language tasks.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            prompt: {
              type: SchemaType.STRING,
              description: "The prompt to send to Claude",
            },
          },
          required: ["prompt"],
        },
      },
      {
        name: "task_complete",
        description:
          "Signal that the automation task is finished. Call this once all work is done.",
        parameters: {
          type: SchemaType.OBJECT,
          properties: {
            status: {
              type: SchemaType.STRING,
              description:
                "Final status: 'COMPLETED' if fully done, 'WAITING_CONSUMER' if awaiting human review",
            },
            summary: {
              type: SchemaType.STRING,
              description: "Human-readable summary of what was accomplished",
            },
          },
          required: ["status", "summary"],
        },
      },
    ],
  },
];

export async function processSingleTicket(
  taskId: string,
  taskType?: TaskType
): Promise<void> {
  if (inProgress.has(taskId)) return;
  inProgress.add(taskId);
  try {
    await _runTask(taskId, taskType);
  } finally {
    inProgress.delete(taskId);
  }
}

async function _runTask(taskId: string, taskType?: TaskType): Promise<void> {
  const [task] = await db
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) throw new Error(`Task ${taskId} not found`);

  const effectiveType: TaskType | null = taskType ?? task.taskType;
  if (!effectiveType) {
    throw new Error(`Task ${taskId} has no task type — set it before starting`);
  }

  if (taskType && task.taskType !== taskType) {
    await db.update(tasks).set({ taskType }).where(eq(tasks.id, taskId));
  }

  await db
    .update(tasks)
    .set({ status: "IN_PROGRESS", startedAt: new Date(), errorMessage: null })
    .where(eq(tasks.id, taskId));

  broadcast("task_updated", { id: taskId, status: "IN_PROGRESS" });

  const logLines: string[] = [];

  const appendLog = async (line: string): Promise<void> => {
    const ts = new Date().toISOString();
    const entry = `[${ts}] ${line}`;
    logLines.push(entry);
    console.log(`[task:${taskId}] ${line}`);
    await db
      .update(tasks)
      .set({ executionLog: logLines.join("\n") })
      .where(eq(tasks.id, taskId));
    await db
      .insert(taskLogs)
      .values({ taskId, level: "info", message: line });
    broadcast("task_log", { taskId, message: entry });
  };

  try {
    const { finalStatus, summary, result } = await runAgentLoop(
      taskId,
      task.title ?? "",
      task.description ?? "",
      effectiveType,
      task.supplierName ?? "",
      task.supplierUuid ?? "",
      appendLog
    );

    await db
      .update(tasks)
      .set({
        status: finalStatus,
        completedAt: new Date(),
        result,
        executionLog: logLines.join("\n"),
      })
      .where(eq(tasks.id, taskId));

    broadcast("task_updated", { id: taskId, status: finalStatus, result });

    await notifySlack(task.jiraTicketId ?? taskId, effectiveType, finalStatus, summary);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    await db
      .update(tasks)
      .set({
        status: "FAILED",
        completedAt: new Date(),
        errorMessage: msg,
        executionLog: logLines.join("\n"),
      })
      .where(eq(tasks.id, taskId));

    broadcast("task_updated", { id: taskId, status: "FAILED", errorMessage: msg });
  }
}

interface AgentOutcome {
  finalStatus: "COMPLETED" | "WAITING_CONSUMER";
  summary: string;
  result: unknown;
}

async function runAgentLoop(
  taskId: string,
  title: string,
  description: string,
  taskType: TaskType,
  supplierName: string,
  supplierUuid: string,
  appendLog: (line: string) => Promise<void>
): Promise<AgentOutcome> {
  const workspace = process.env.SCRIPT_WORKSPACE ?? "/tmp";
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    tools: AGENT_TOOLS,
    systemInstruction: `You are SALTonomous, an automation agent for product data management.
You execute tasks by running scripts in the workspace directory using the provided tools.

${BASE_CONTEXT}

General rules:
- Execute the appropriate scripts for the task type with the supplier's details.
- After each command, check its output before proceeding.
- When finished, call task_complete with status COMPLETED or WAITING_CONSUMER.
- WAITING_CONSUMER means the automation is done but a human needs to review before the process is fully complete.
- COMPLETED means the task is fully done with no further action needed.`,
  });

  const pipelinePrompt = taskType === "IMAGE_ACQUISITION"
    ? IMAGE_ACQUISITION_PROMPT
    : SALT_UPLOAD_PROMPT;

  const userMessage = `Process this task:

Type: ${taskType}
Jira Ticket: ${taskId}
Title: ${title}
Description: ${description || "(no description)"}
Supplier Name: ${supplierName || "(unknown)"}
Supplier UUID: ${supplierUuid || "(unknown)"}
Workspace: ${workspace}

${pipelinePrompt}`;

  await appendLog(`[AGENT] Starting ${taskType} — ${title}`);

  const chat = model.startChat();
  let response = await chat.sendMessage(userMessage);
  let iterations = 0;
  const MAX_ITER = 35;
  let outcome: AgentOutcome | null = null;

  while (iterations < MAX_ITER) {
    iterations++;
    const calls = response.response.functionCalls();

    if (!calls || calls.length === 0) {
      if (iterations === 1) {
        response = await chat.sendMessage(
          "Please use the available tools to complete the task. Start by exploring the workspace."
        );
        continue;
      }
      break;
    }

    const responseParts: Part[] = [];
    let done = false;

    for (const call of calls) {
      const args = call.args as Record<string, string>;

      if (call.name === "task_complete") {
        const rawStatus = args.status ?? "COMPLETED";
        const finalStatus: "COMPLETED" | "WAITING_CONSUMER" =
          rawStatus === "WAITING_CONSUMER" ? "WAITING_CONSUMER" : "COMPLETED";
        outcome = { finalStatus, summary: args.summary ?? "Task complete", result: { finalSummary: args.summary ?? "Task complete" } };
        await appendLog(`[DONE] ${finalStatus} — ${args.summary}`);
        done = true;
        responseParts.push({
          functionResponse: { name: "task_complete", response: { acknowledged: true } },
        });
      } else if (call.name === "run_command") {
        const cmd = args.command ?? "";
        await appendLog(`[CMD] $ ${cmd}`);
        const res = await runCommand(cmd);
        const output = [res.stdout, res.stderr].filter(Boolean).join("\n") || "(no output)";
        await appendLog(output);
        responseParts.push({
          functionResponse: {
            name: "run_command",
            response: { stdout: res.stdout, stderr: res.stderr, exitCode: res.exitCode },
          },
        });
      } else if (call.name === "run_claude") {
        const prompt = args.prompt ?? "";
        await appendLog(`[CLAUDE] prompt: ${prompt.slice(0, 120)}...`);
        const res = await runClaude(prompt);
        const output = [res.stdout, res.stderr].filter(Boolean).join("\n") || "(no output)";
        await appendLog(`[CLAUDE] ${output.slice(0, 500)}`);
        responseParts.push({
          functionResponse: {
            name: "run_claude",
            response: { output: res.stdout, error: res.stderr, exitCode: res.exitCode },
          },
        });
      }
    }

    response = await chat.sendMessage(responseParts);
    if (done) break;
  }

  if (!outcome) {
    throw new Error(
      `Agent did not call task_complete after ${iterations} iterations`
    );
  }

  return outcome;
}

async function notifySlack(
  ticketId: string,
  taskType: TaskType,
  status: string,
  summary: string
): Promise<void> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return;

  const channel =
    taskType === "IMAGE_ACQUISITION"
      ? process.env.SLACK_CHANNEL_IMAGE
      : process.env.SLACK_CHANNEL_SALT;

  const emoji =
    status === "COMPLETED"
      ? ":white_check_mark:"
      : status === "WAITING_CONSUMER"
      ? ":eyes:"
      : ":x:";

  try {
    const wh = new IncomingWebhook(url);
    await wh.send({
      channel: channel ?? undefined,
      text: `${emoji} *SALTonomous* [${taskType}] ${ticketId} → ${status}\n${summary}`,
    });
  } catch (err) {
    console.error("Slack notification failed:", err);
  }
}
