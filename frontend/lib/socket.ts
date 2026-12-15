"use client";

import { useEffect, useRef } from "react";
import type { ChatEvent } from "./types";

export type ConnectionStatus = "connecting" | "open" | "closed";

type SocketHandlers = {
  onEvent: (event: ChatEvent) => void;
  /** Called on every open. `isReconnect` is true for any open after the first. */
  onOpen?: (isReconnect: boolean) => void;
  onStatus?: (status: ConnectionStatus) => void;
  /** The server closed the socket with 4401: the session is gone. */
  onSessionExpired: () => void;
};

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000/api/ws";
const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 30_000;

/** Keeps one WebSocket open to the API and reconnects with exponential backoff. */
export function useChatSocket(handlers: SocketHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let hasOpened = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      handlersRef.current.onStatus?.("connecting");
      socket = new WebSocket(WS_URL);

      socket.onopen = () => {
        const isReconnect = hasOpened;
        hasOpened = true;
        attempt = 0;
        handlersRef.current.onStatus?.("open");
        handlersRef.current.onOpen?.(isReconnect);
      };

      socket.onmessage = (message) => {
        try {
          handlersRef.current.onEvent(JSON.parse(message.data) as ChatEvent);
        } catch {
          // Ignore frames that are not valid events.
        }
      };

      socket.onclose = (event) => {
        if (stopped) return;
        if (event.code === 4401) {
          handlersRef.current.onSessionExpired();
          return;
        }
        handlersRef.current.onStatus?.("closed");
        const delay = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
        attempt += 1;
        timer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, []);
}
