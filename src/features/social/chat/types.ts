export type ChatChannel = "global" | "team" | "whisper";

export const CHANNEL_LABELS: Record<ChatChannel, string> = {
  global: "전체",
  team: "팀",
  whisper: "귓속말",
};

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  channel: ChatChannel;
  content: string;
  targetId?: string;
  timestamp: number;
}
