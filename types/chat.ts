import type { MessageType } from "@prisma/client";

export type ChatMessage = {
  id: string;
  matchId: string;
  senderId: string;
  content: string;
  type: MessageType;
  sentAt: string;
  readAt: string | null;
};

export type SocketEvents = {
  join_match: { matchId: string };
  leave_match: { matchId: string };
  send_message: { matchId: string; content: string; type: MessageType };
  typing: { matchId: string; isTyping: boolean };
  mark_read: { matchId: string; messageIds: string[] };
};

export type ServerEvents = {
  message_new: ChatMessage;
  message_read: { matchId: string; messageIds: string[]; readAt: string };
  typing: { matchId: string; userId: string; isTyping: boolean };
  error: { message: string };
};
