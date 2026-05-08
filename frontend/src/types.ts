export type TaskType = "IMAGE_ACQUISITION" | "SALT_UPLOAD";

export type TaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "WAITING_CONSUMER"
  | "COMPLETED"
  | "FAILED";

export interface Task {
  id: string;
  jiraTicketId: string | null;
  jiraTicketUrl: string | null;
  title: string | null;
  description: string | null;
  taskType: TaskType | null;
  supplierUuid: string | null;
  supplierName: string | null;
  status: TaskStatus;
  executionLog: string | null;
  result: { finalSummary?: string } | null;
  errorMessage: string | null;
  slackSent: boolean;
  slackChannel: string | null;
  createdAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface TaskLog {
  id: string;
  taskId: string | null;
  level: string | null;
  message: string | null;
  createdAt: string | null;
}
