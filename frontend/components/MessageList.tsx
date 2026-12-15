"use client";

import { ArrowDown, Loader2, Pencil } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { dayKey, formatDay, formatFull, formatTime } from "@/lib/format";
import { splitMessage } from "@/lib/mentions";
import type { Mention, Message } from "@/lib/types";
import { Avatar } from "./Avatar";
import { Composer } from "./Composer";

const NEAR_BOTTOM_PX = 80;

type MessageListProps = {
  conversationId: string;
  /** Oldest first. */
  messages: Message[];
  meId: string;
  hasMore: boolean;
  loadingOlder: boolean;
  maxLength: number;
  /** Set for channels, so edits can tag members. Undefined in direct messages. */
  channelId?: string;
  onLoadOlder: () => void;
  onEdit: (messageId: string, text: string, mentions: Mention[]) => Promise<void>;
};

function MessageText({ message }: { message: Message }) {
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">
      {splitMessage(message.text, message.mentions).map((part, index) =>
        part.kind === "mention" ? (
          <span key={index} className="tag">
            {part.text}
          </span>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </p>
  );
}

export function MessageList({ conversationId, messages, meId, hasMore, loadingOlder, maxLength, channelId, onLoadOlder, onEdit }: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const previous = useRef<{ conversationId: string; firstSeq?: number; lastSeq?: number; scrollHeight: number } | null>(null);
  const latest = useRef({ hasMore, loadingOlder, onLoadOlder });
  latest.current = { hasMore, loadingOlder, onLoadOlder };
  const [unseen, setUnseen] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);

  const scrollToBottom = (behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (!el) return;
    if (behavior === "smooth") el.scrollTo({ top: el.scrollHeight, behavior });
    else el.scrollTop = el.scrollHeight;
  };

  // Keep the reader's place: stay at the bottom, hold position when older messages are added above.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const before = previous.current;
    const firstSeq = messages[0]?.seq;
    const lastSeq = messages[messages.length - 1]?.seq;

    if (!before || before.conversationId !== conversationId) {
      scrollToBottom();
      setUnseen(0);
      setEditingId(null);
    } else if (before.firstSeq === undefined && firstSeq !== undefined) {
      scrollToBottom(); // first messages of this conversation arrived
    } else {
      if (firstSeq !== undefined && before.firstSeq !== undefined && firstSeq < before.firstSeq) {
        el.scrollTop += el.scrollHeight - before.scrollHeight;
      }
      if (lastSeq !== undefined && before.lastSeq !== undefined && lastSeq > before.lastSeq) {
        const newest = messages[messages.length - 1];
        const wasNearBottom = before.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
        if (newest.author.id === meId || wasNearBottom) scrollToBottom();
        else setUnseen((count) => count + messages.filter((m) => m.seq > before.lastSeq!).length);
      }
    }

    previous.current = { conversationId, firstSeq, lastSeq, scrollHeight: el.scrollHeight };

    // A short conversation never reaches the top sentinel by scrolling, so keep loading until it fills the pane.
    if (messages.length > 0 && hasMore && !loadingOlder && el.scrollHeight <= el.clientHeight) onLoadOlder();
  });

  useEffect(() => {
    const el = scrollRef.current;
    const sentinel = topRef.current;
    if (!el || !sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const { hasMore, loadingOlder, onLoadOlder } = latest.current;
        if (entries.some((entry) => entry.isIntersecting) && hasMore && !loadingOlder) onLoadOlder();
      },
      { root: el, rootMargin: "200px 0px 0px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [conversationId]);

  function onScroll() {
    const el = scrollRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX) setUnseen(0);
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scrollRef} data-testid="message-scroll" onScroll={onScroll} className="h-full overflow-y-auto px-4 py-4 sm:px-6">
        <div ref={topRef} aria-hidden className="h-px" />
        {loadingOlder && (
          <div role="status" className="flex items-center justify-center gap-2 py-3 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading older messages…
          </div>
        )}
        {!hasMore && messages.length > 0 && (
          <p className="py-4 text-center text-xs text-slate-400">You have reached the beginning of this conversation.</p>
        )}
        {messages.length === 0 && !hasMore && (
          <div className="grid h-full place-items-center text-center">
            <div>
              <p className="font-medium text-slate-700">No messages yet</p>
              <p className="mt-1 text-sm text-slate-500">Say hello to get the conversation going.</p>
            </div>
          </div>
        )}

        <div className="space-y-1">
          {messages.map((message, index) => {
            const newDay = index === 0 || dayKey(messages[index - 1].created_at) !== dayKey(message.created_at);
            const mine = message.author.id === meId;
            return (
              <Fragment key={message.id}>
                {newDay && (
                  <div role="separator" className="flex items-center gap-3 py-3 text-xs font-medium text-slate-500">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span>{formatDay(message.created_at)}</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                )}
                <article className="group relative flex gap-3 rounded-lg px-2 py-2 hover:bg-slate-100/70">
                  <Avatar username={message.author.username} />
                  <div className="min-w-0 flex-1">
                    <header className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-slate-900">{message.author.username}</span>
                      <time dateTime={message.created_at} title={formatFull(message.created_at)} className="text-xs text-slate-500">
                        {formatTime(message.created_at)}
                      </time>
                      {message.edited && (
                        <span title={`Edited ${formatFull(message.updated_at)}`} className="text-xs text-slate-400">
                          (edited)
                        </span>
                      )}
                    </header>
                    {editingId === message.id ? (
                      <div className="mt-1.5">
                        <Composer
                          maxLength={maxLength}
                          channelId={channelId}
                          ariaLabel="Edit message"
                          initialText={message.text}
                          initialMentions={message.mentions}
                          submitLabel="Save"
                          autoFocus
                          onCancel={() => setEditingId(null)}
                          onSubmit={async (text, mentions) => {
                            await onEdit(message.id, text, mentions);
                            setEditingId(null);
                          }}
                        />
                      </div>
                    ) : (
                      <MessageText message={message} />
                    )}
                  </div>
                  {mine && editingId !== message.id && (
                    <button
                      type="button"
                      aria-label="Edit message"
                      title="Edit message"
                      onClick={() => setEditingId(message.id)}
                      className="absolute right-3 top-2 hidden size-7 place-items-center rounded-md border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-slate-900 group-hover:grid focus-visible:grid"
                    >
                      <Pencil className="size-3.5" aria-hidden />
                    </button>
                  )}
                </article>
              </Fragment>
            );
          })}
        </div>
      </div>

      {unseen > 0 && (
        <button
          type="button"
          onClick={() => {
            scrollToBottom("smooth");
            setUnseen(0);
          }}
          className="absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-lg hover:bg-indigo-700"
        >
          <ArrowDown className="size-4" aria-hidden />
          New messages
        </button>
      )}
    </div>
  );
}
