import { firestoreService } from "@/global/services/firestoreService";
import type { LogEntry, LogLevel, LogCategory } from "@/features/accounts/logs/types";

const logDb = firestoreService<LogEntry>("logs");

// Writes a new log entry keyed by a uid + timestamp id so entries are naturally ordered and unique per user.
export const writeLog = async (
  uid: string,
  level: LogLevel,
  category: LogCategory,
  message: string,
  detail?: string,
): Promise<void> => {
  const id = `${uid}_${Date.now()}`;
  const entry: LogEntry = {
    uid,
    level,
    category,
    message,
    ...(detail !== undefined && { detail }),
    createdAt: Date.now(),
  };
  await logDb.create(id, entry);
};

// Fetches all log entries belonging to a user.
export const getLogsByUser = async (uid: string): Promise<LogEntry[]> => {
  return logDb.queryByFilters([{ field: "uid", operator: "==", value: uid }]);
};

// Fetches a user's log entries filtered by severity level.
export const getLogsByLevel = async (uid: string, level: LogLevel): Promise<LogEntry[]> => {
  return logDb.queryByFilters([
    { field: "uid", operator: "==", value: uid },
    { field: "level", operator: "==", value: level },
  ]);
};

// Fetches a user's log entries filtered by category.
export const getLogsByCategory = async (uid: string, category: LogCategory): Promise<LogEntry[]> => {
  return logDb.queryByFilters([
    { field: "uid", operator: "==", value: uid },
    { field: "category", operator: "==", value: category },
  ]);
};
