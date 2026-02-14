export type ChatChannel = "global" | "team" | "whisper";

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  channel: ChatChannel;
  content: string;
  targetId?: string;
  timestamp: number;
}
