import type { Task, TaskLog, TaskType } from "./types";

const API = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3001";

export async function fetchTasks(): Promise<{ tasks: Task[]; limit: number; offset: number }> {
  const res = await fetch(`${API}/api/tasks`);
  if (!res.ok) throw new Error(`fetchTasks: ${res.status}`);
  return res.json() as Promise<{ tasks: Task[]; limit: number; offset: number }>;
}

export async function fetchTaskDetail(id: string): Promise<Task & { logs: TaskLog[] }> {
  const res = await fetch(`${API}/api/tasks/${id}`);
  if (!res.ok) throw new Error(`fetchTaskDetail: ${res.status}`);
  return res.json() as Promise<Task & { logs: TaskLog[] }>;
}

export async function patchTask(
  id: string,
  body: { taskType?: TaskType; trigger?: boolean }
): Promise<void> {
  const res = await fetch(`${API}/api/tasks/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`patchTask: ${res.status}`);
}

export function sseUrl(): string {
  return `${API}/api/tasks/stream`;
}
