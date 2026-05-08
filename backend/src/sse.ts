import { type Response } from "express";
import { randomUUID } from "crypto";

interface SseClient {
  id: string;
  res: Response;
}

const clients = new Map<string, SseClient>();

export function addSseClient(res: Response): string {
  const id = randomUUID();
  clients.set(id, { id, res });
  return id;
}

export function removeSseClient(id: string): void {
  clients.delete(id);
}

export function broadcast(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients.values()) {
    try {
      client.res.write(payload);
    } catch {
      clients.delete(client.id);
    }
  }
}
