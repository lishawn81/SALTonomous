import { db } from "../db/index.js";
import { tasks } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { broadcast } from "../sse.js";
import type { JiraIssue } from "../types/index.js";

function base(): string {
  return process.env.JIRA_BASE_URL!;
}

function authHeader(): string {
  const creds = `${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`;
  return `Basic ${Buffer.from(creds).toString("base64")}`;
}

function projectKey(): string {
  return process.env.JIRA_PROJECT_KEY ?? "SALT";
}

export async function fetchOpenTickets(): Promise<JiraIssue[]> {
  const jql = `project = SALT AND assignee = "shawn.li@usepepper.com" AND resolution = Unresolved ORDER BY created DESC`;
  const res = await fetch(`${base()}/rest/api/3/search/jql`, {
    method: "POST",
    headers: {
      Authorization: authHeader(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      jql,
      fields: ["summary", "description", "status", "assignee"],
      maxResults: 50,
    }),
  });
  if (!res.ok) {
    throw new Error(`Jira API error ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as { issues: JiraIssue[] };
  return data.issues;
}

export async function syncTickets(): Promise<number> {
  const issues = await fetchOpenTickets();
  let created = 0;

  for (const issue of issues) {
    const found = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.jiraTicketId, issue.key))
      .limit(1);

    if (found.length > 0) continue;

    const [newTask] = await db
      .insert(tasks)
      .values({
        jiraTicketId: issue.key,
        jiraTicketUrl: `${base()}/browse/${issue.key}`,
        title: issue.fields.summary,
        description: extractText(issue.fields.description),
        taskType: null,
        status: "PENDING",
      })
      .returning();

    broadcast("task_created", newTask);
    created++;
  }

  return created;
}

function extractText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === "text" && typeof n.text === "string") return n.text;
  if (Array.isArray(n.content)) return n.content.map(extractText).join(" ");
  return "";
}
