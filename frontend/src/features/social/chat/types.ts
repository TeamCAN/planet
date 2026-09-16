// Supported chat channel types: global broadcast, team-only, or private whisper
export type ChatChannel = "global" | "team" | "whisper";

// Display labels (Korean) shown in the UI for each chat channel
export const CHANNEL_LABELS: Record<ChatChannel, string> = {
  global: "전체",
  team: "팀",
  whisper: "귓속말",
};

// Shape of a single chat message as stored/transmitted
export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  channel: ChatChannel;
  content: string;
  targetId?: string;
  timestamp: number;
}
