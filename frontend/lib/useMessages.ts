"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, apiPatch, apiPost, ApiError } from "./api";
import type { ChatEvent, Mention, Message, MessagePage } from "./types";

type Options = {
  conversationId: string;
  subscribe: (listener: (event: ChatEvent) => void) => () => void;
  /** Changes whenever the socket reconnects, which triggers a refetch of the latest page. */
  reconnects: number;
  pageSize: number;
};

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : "Something went wrong");

/**
 * Messages of one conversation, oldest first. The newest page loads first. Older pages load with
 * skip and limit against the snapshot marker (`as_of`), so messages arriving meanwhile cannot shift
 * the offsets. Live messages are appended by `seq` and never counted in the skip.
 */
export function useMessages({ conversationId, subscribe, reconnects, pageSize }: Options) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [olderError, setOlderError] = useState("");

  const messagesRef = useRef<Message[]>([]);
  const snapshot = useRef({ asOf: 0, loaded: 0 });
  const generation = useRef(0);
  const loadingRef = useRef(true);
  const loadingOlderRef = useRef(false);
  const pending = useRef<Message[]>([]);
  const lastConversation = useRef<string | null>(null);

  const commit = useCallback((next: Message[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const fetchLatest = useCallback(async () => {
    const gen = ++generation.current;
    loadingRef.current = true;
    try {
      const data = await apiGet<MessagePage>(`/conversations/${conversationId}/messages?limit=${pageSize}`);
      if (gen !== generation.current) return;
      snapshot.current = { asOf: data.as_of, loaded: data.items.length };
      commit([...data.items].reverse());
      setHasMore(data.has_more);
      setError("");
    } catch (err) {
      if (gen !== generation.current) return;
      setError(errorText(err));
    } finally {
      if (gen === generation.current) {
        loadingRef.current = false;
        setLoading(false);
        const queued = pending.current;
        pending.current = [];
        queued.forEach((message) => applyCreated(message));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, pageSize, commit]);

  const applyCreated = useCallback(
    (message: Message) => {
      const current = messagesRef.current;
      if (current.some((m) => m.id === message.id)) return;
      const last = current[current.length - 1];
      if (last && message.seq <= last.seq) return;
      if (last && message.seq > last.seq + 1) {
        void fetchLatest(); // missed something: reload the newest page
        return;
      }
      commit([...current, message]);
    },
    [commit, fetchLatest],
  );

  const applyUpdated = useCallback(
    (message: Message) => {
      const current = messagesRef.current;
      if (!current.some((m) => m.id === message.id)) return;
      commit(current.map((m) => (m.id === message.id ? message : m)));
    },
    [commit],
  );

  // Load (or reload after a reconnect). A different conversation starts from scratch.
  useEffect(() => {
    if (lastConversation.current !== conversationId) {
      lastConversation.current = conversationId;
      generation.current += 1;
      pending.current = [];
      snapshot.current = { asOf: 0, loaded: 0 };
      loadingOlderRef.current = false;
      commit([]);
      setHasMore(false);
      setError("");
      setOlderError("");
      setLoadingOlder(false);
      setLoading(true);
    }
    void fetchLatest();
  }, [conversationId, reconnects, fetchLatest, commit]);

  useEffect(
    () =>
      subscribe((event) => {
        if (!("conversation_id" in event) || event.conversation_id !== conversationId) return;
        if (event.type === "message.created") {
          if (loadingRef.current) pending.current.push(event.message);
          else applyCreated(event.message);
        } else if (event.type === "message.updated") {
          applyUpdated(event.message);
        }
      }),
    [subscribe, conversationId, applyCreated, applyUpdated],
  );

  const loadOlder = useCallback(async () => {
    if (loadingOlderRef.current || loadingRef.current || !hasMore) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    setOlderError("");
    const gen = generation.current;
    const { asOf, loaded } = snapshot.current;
    try {
      const data = await apiGet<MessagePage>(
        `/conversations/${conversationId}/messages?limit=${pageSize}&skip=${loaded}&as_of=${asOf}`,
      );
      if (gen !== generation.current) return;
      const known = new Set(messagesRef.current.map((m) => m.id));
      const older = [...data.items].reverse().filter((m) => !known.has(m.id));
      snapshot.current = { asOf, loaded: loaded + data.items.length };
      commit([...older, ...messagesRef.current]);
      setHasMore(data.has_more);
    } catch (err) {
      if (gen === generation.current) setOlderError(errorText(err));
    } finally {
      if (gen === generation.current) {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      }
    }
  }, [conversationId, pageSize, hasMore, commit]);

  const send = useCallback(
    async (text: string, mentions: Mention[]) => {
      const message = await apiPost<Message>(`/conversations/${conversationId}/messages`, {
        text,
        mentions: mentions.map((m) => m.user_id),
      });
      applyCreated(message);
    },
    [conversationId, applyCreated],
  );

  const edit = useCallback(
    async (messageId: string, text: string, mentions: Mention[]) => {
      const message = await apiPatch<Message>(`/conversations/${conversationId}/messages/${messageId}`, {
        text,
        mentions: mentions.map((m) => m.user_id),
      });
      applyUpdated(message);
    },
    [conversationId, applyUpdated],
  );

  return { messages, loading, loadingOlder, hasMore, error, olderError, loadOlder, send, edit, reload: fetchLatest };
}
