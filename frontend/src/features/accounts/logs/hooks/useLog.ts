import { useCallback } from "react";
import { useAsyncAction } from "@/global/hooks/useAsyncAction";
import * as logService from "@/features/accounts/logs/services/logService";
import type { LogEntry, LogLevel, LogCategory } from "@/features/accounts/logs/types";

// Provides fetch/filter/write operations over a user's activity logs stored in Firestore.
export const useLog = () => {
  const { data: logs, loading, error, execute, reset } = useAsyncAction<LogEntry[]>();

  const fetchLogs = useCallback(
    (uid: string) => execute(() => logService.getLogsByUser(uid)),
    [execute],
  );

  const fetchLogsByLevel = useCallback(
    (uid: string, level: LogLevel) => execute(() => logService.getLogsByLevel(uid, level)),
    [execute],
  );

  const fetchLogsByCategory = useCallback(
    (uid: string, category: LogCategory) => execute(() => logService.getLogsByCategory(uid, category)),
    [execute],
  );

  const writeLog = useCallback(
    (uid: string, level: LogLevel, category: LogCategory, message: string, detail?: string) =>
      execute(async () => {
        await logService.writeLog(uid, level, category, message, detail);
        return logService.getLogsByUser(uid);
      }),
    [execute],
  );

  return { logs, loading, error, fetchLogs, fetchLogsByLevel, fetchLogsByCategory, writeLog, reset };
};
