// Shapes returned by the API. Keep these aligned with app/schemas.py.

export type UserPublic = { id: string; username: string };
export type UserMe = UserPublic & { email: string };

export type Channel = { id: string; name: string; visibility: string; is_member: boolean; unread_count?: number };
export type ChannelList = { joined: Channel[]; others: Channel[] };

export type Dm = { id: string; other_user: UserPublic; unread_count?: number };

export type Mention = { user_id: string; username: string };

export type Message = {
  id: string;
  conversation_id: string;
  seq: number;
  author: UserPublic;
  text: string;
  mentions: Mention[];
  created_at: string;
  updated_at: string;
  edited: boolean;
};

export type MessagePage = { items: Message[]; as_of: number; has_more: boolean };

export type AppConfig = { message_max_length: number; page_size_default: number; page_size_max: number };

type SearchConversation = {
  id: string;
  type: "channel" | "dm";
  name: string | null;
  other_user: UserPublic | null;
};
export type SearchItem = { message: Message; conversation: SearchConversation };
export type SearchPage = { items: SearchItem[]; has_more: boolean };

// Live events pushed over the WebSocket.
export type ChatEvent =
  | { type: "message.created"; conversation_id: string; message: Message }
  | { type: "message.updated"; conversation_id: string; message: Message }
  | { type: "member.joined"; conversation_id: string; user: UserPublic }
  | { type: "member.left"; conversation_id: string; user: UserPublic }
  | { type: "membership.changed"; conversation_id: string; joined: boolean }
  | { type: "dm.created"; dm: Dm }
  | { type: "read.updated"; conversation_id: string };
