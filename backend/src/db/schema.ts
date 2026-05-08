import {
  pgTable,
  pgEnum,
  uuid,
  text,
  boolean,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";

export const taskTypeEnum = pgEnum("task_type", [
  "IMAGE_ACQUISITION",
  "SALT_UPLOAD",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "PENDING",
  "IN_PROGRESS",
  "WAITING_CONSUMER",
  "COMPLETED",
  "FAILED",
]);

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  jiraTicketId: text("jira_ticket_id").unique(),
  jiraTicketUrl: text("jira_ticket_url"),
  title: text("title"),
  description: text("description"),
  taskType: taskTypeEnum("task_type"),
  supplierUuid: text("supplier_uuid"),
  supplierName: text("supplier_name"),
  status: taskStatusEnum("status").default("PENDING"),
  executionLog: text("execution_log"),
  result: jsonb("result"),
  errorMessage: text("error_message"),
  slackSent: boolean("slack_sent").default(false),
  slackChannel: text("slack_channel"),
  createdAt: timestamp("created_at").defaultNow(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

export const taskLogs = pgTable("task_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").references(() => tasks.id),
  level: text("level"),
  message: text("message"),
  createdAt: timestamp("created_at").defaultNow(),
});
