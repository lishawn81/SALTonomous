export type TaskType = "IMAGE_ACQUISITION" | "SALT_UPLOAD";

export type TaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "WAITING_CONSUMER"
  | "COMPLETED"
  | "FAILED";

export interface JiraIssue {
  id: string;
  key: string;
  self: string;
  fields: {
    summary: string;
    description: unknown;
    status: { name: string };
    assignee: { displayName: string; accountId: string } | null;
    [key: string]: unknown;
  };
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}
