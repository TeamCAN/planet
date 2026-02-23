export type LogLevel = "info" | "warn" | "error";

export type LogCategory = "auth" | "save" | "settings" | "network" | "system";

export interface LogEntry {
  uid: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  detail?: string;
  createdAt: number;
}
