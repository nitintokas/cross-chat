"use client";

import { useRouter } from "next/navigation";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";
import { ConnectionStatus, useChatSocket } from "@/lib/socket";
import type { AppConfig, ChannelList, ChatEvent, Dm, Message, UserMe } from "@/lib/types";

type Listener = (event: ChatEvent) => void;

export type Toast = { id: string; conversationId: string; title: string; preview: string };

const MAX_TOASTS = 3;
const PREVIEW_LENGTH = 80;
const APP_NAME = "Cross Chat";
// A live event about the user's own action arrives while their own reload is still running.
// Waiting a moment lets that reload finish, so the event only reloads again if the lists are behind.
const EVENT_RELOAD_DELAY_MS = 150;

type MembershipEvent = Extract<ChatEvent, { type: "membership.changed" | "dm.created" }>;

function listsShow(event: MembershipEvent, channels: ChannelList, dms: Dm[]): boolean {
  if (event.type === "dm.created") return dms.some((dm) => dm.id === event.dm.id);
  const present = channels.joined.some((c) => c.id === event.conversation_id) || dms.some((dm) => dm.id === event.conversation_id);
  return present === event.joined;
}

function unreadFromLists(channels: ChannelList, dms: Dm[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of [...channels.joined, ...dms]) {
    if (item.unread_count) counts[item.id] = item.unread_count;
  }
  return counts;
}

function preview(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > PREVIEW_LENGTH ? `${flat.slice(0, PREVIEW_LENGTH)}…` : flat;
}

type ChatContextValue = {
  me: UserMe;
  config: AppConfig;
  channels: ChannelList;
  dms: Dm[];
  listsLoaded: boolean;
  listsError: string;
  connection: ConnectionStatus;
  /** Increases every time the socket reconnects, so open conversations know to refetch. */
  reconnects: number;
  /** Unread messages per conversation id. Missing means zero. */
  unread: Record<string, number>;
  totalUnread: number;
  /** Tell the provider which conversation is open, so it is read instead of counted. */
  setActiveConversation: (id: string | undefined) => void;
  toasts: Toast[];
  dismissToast: (id: string) => void;
  refreshLists: () => Promise<void>;
  subscribe: (listener: Listener) => () => void;
  logout: () => Promise<void>;
};

const ChatContext = createContext<ChatContextValue | null>(null);

export function useChat(): ChatContextValue {
  const value = useContext(ChatContext);
  if (!value) throw new Error("useChat must be used inside ChatProvider");
  return value;
}

export function ChatProvider({ me, config, children }: { me: UserMe; config: AppConfig; children: ReactNode }) {
  const router = useRouter();
  const [channels, setChannels] = useState<ChannelList>({ joined: [], others: [] });
  const [dms, setDms] = useState<Dm[]>([]);
  const [listsLoaded, setListsLoaded] = useState(false);
  const [listsError, setListsError] = useState("");
  const [connection, setConnection] = useState<ConnectionStatus>("connecting");
  const [reconnects, setReconnects] = useState(0);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [tabVisible, setTabVisible] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const activeRef = useRef<string | undefined>(undefined);
  const listsRef = useRef({ channels, dms });
  const listeners = useRef(new Set<Listener>());
  const pendingEvents = useRef<MembershipEvent[]>([]);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refreshLists = useCallback(async () => {
    try {
      const [channelList, dmList] = await Promise.all([apiGet<ChannelList>("/channels"), apiGet<Dm[]>("/dms")]);
      setChannels(channelList);
      setDms(dmList);
      setUnread(unreadFromLists(channelList, dmList));
      setListsError("");
    } catch (error) {
      setListsError(error instanceof Error ? error.message : "Could not load your channels");
    } finally {
      setListsLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  useEffect(() => {
    listsRef.current = { channels, dms };
  }, [channels, dms]);

  const checkListsAfterEvents = useCallback(
    (event: MembershipEvent) => {
      pendingEvents.current.push(event);
      if (reloadTimer.current) return;
      reloadTimer.current = setTimeout(() => {
        reloadTimer.current = undefined;
        const events = pendingEvents.current;
        pendingEvents.current = [];
        const { channels: channelList, dms: dmList } = listsRef.current;
        if (events.some((item) => !listsShow(item, channelList, dmList))) void refreshLists();
      }, EVENT_RELOAD_DELAY_MS);
    },
    [refreshLists],
  );

  useEffect(
    () => () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
    },
    [],
  );

  const setActiveConversation = useCallback((id: string | undefined) => {
    activeRef.current = id;
    setActiveId(id);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  useEffect(() => {
    const sync = () => setTabVisible(document.visibilityState !== "hidden");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  // The open conversation is read as soon as it is open and the tab can be seen.
  const activeUnread = activeId ? (unread[activeId] ?? 0) : 0;
  useEffect(() => {
    if (!activeId || !tabVisible || activeUnread === 0) return;
    setUnread((current) => ({ ...current, [activeId]: 0 }));
    // A failed call is quiet: the next new message counts again and the server count returns on reload.
    apiPost(`/conversations/${activeId}/read`, {}).catch(() => undefined);
  }, [activeId, tabVisible, activeUnread]);

  const totalUnread = useMemo(() => Object.values(unread).reduce((sum, count) => sum + count, 0), [unread]);

  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) ${APP_NAME}` : APP_NAME;
  }, [totalUnread, activeId]);

  const handleMessageCreated = useCallback(
    (conversationId: string, message: Message) => {
      if (message.author.id === me.id) return;
      setUnread((current) => ({ ...current, [conversationId]: (current[conversationId] ?? 0) + 1 }));
      if (activeRef.current === conversationId) return;

      const { channels: channelList } = listsRef.current;
      const channel = channelList.joined.find((item) => item.id === conversationId);
      const title = channel ? `${message.author.username} in #${channel.name}` : message.author.username;
      const toast: Toast = { id: `${conversationId}:${message.seq}`, conversationId, title, preview: preview(message.text) };
      setToasts((current) => [...current.filter((item) => item.conversationId !== conversationId), toast].slice(-MAX_TOASTS));
    },
    [me.id],
  );

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  useChatSocket({
    onEvent: (event) => {
      if (event.type === "membership.changed" || event.type === "dm.created") checkListsAfterEvents(event);
      if (event.type === "message.created") handleMessageCreated(event.conversation_id, event.message);
      if (event.type === "read.updated") setUnread((current) => ({ ...current, [event.conversation_id]: 0 }));
      listeners.current.forEach((listener) => listener(event));
    },
    onOpen: (isReconnect) => {
      if (!isReconnect) return;
      setReconnects((count) => count + 1);
      void refreshLists();
    },
    onStatus: setConnection,
    onSessionExpired: () => router.push("/login"),
  });

  const logout = useCallback(async () => {
    try {
      await apiPost("/auth/logout");
    } catch {
      // The session may already be gone. Either way the user ends up on the login page.
    }
    router.push("/login");
  }, [router]);

  const value = useMemo(
    () => ({
      me,
      config,
      channels,
      dms,
      listsLoaded,
      listsError,
      connection,
      reconnects,
      unread,
      totalUnread,
      setActiveConversation,
      toasts,
      dismissToast,
      refreshLists,
      subscribe,
      logout,
    }),
    [
      me,
      config,
      channels,
      dms,
      listsLoaded,
      listsError,
      connection,
      reconnects,
      unread,
      totalUnread,
      setActiveConversation,
      toasts,
      dismissToast,
      refreshLists,
      subscribe,
      logout,
    ],
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
