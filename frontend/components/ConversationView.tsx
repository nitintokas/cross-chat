"use client";

import { Hash, Loader2, LogOut, WifiOff } from "lucide-react";
import { useState } from "react";
import { apiPost } from "@/lib/api";
import { useMessages } from "@/lib/useMessages";
import type { Channel } from "@/lib/types";
import { Avatar } from "./Avatar";
import { useChat } from "./ChatProvider";
import { Composer } from "./Composer";
import { ConfirmLeaveDialog } from "./ConfirmLeaveDialog";
import { MessageList } from "./MessageList";

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid flex-1 place-items-center px-6 text-center">{children}</div>;
}

function MessageSkeleton() {
  return (
    <div role="status" className="flex-1 space-y-5 px-6 py-6">
      <span className="sr-only">Loading messages</span>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex animate-pulse gap-3">
          <div className="size-9 rounded-lg bg-slate-200" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-32 rounded bg-slate-200" />
            <div className="h-3 w-2/3 rounded bg-slate-200" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ConnectionBadge() {
  const { connection } = useChat();
  if (connection === "open") return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
      <WifiOff className="size-3.5" aria-hidden />
      {connection === "connecting" ? "Connecting…" : "Reconnecting…"}
    </span>
  );
}

function JoinPrompt({ channel }: { channel: Channel }) {
  const { refreshLists } = useChat();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function join() {
    setPending(true);
    setError("");
    try {
      await apiPost(`/channels/${channel.id}/join`);
      await refreshLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join the channel");
      setPending(false);
    }
  }

  return (
    <Centered>
      <div className="max-w-sm">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-indigo-100 text-indigo-600">
          <Hash className="size-7" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">{channel.name}</h1>
        <p className="mt-2 text-sm text-slate-600">This is a public channel. Join it to read and post messages.</p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="button" onClick={() => void join()} disabled={pending} className="btn-primary mt-5">
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Join channel
        </button>
      </div>
    </Centered>
  );
}

type PaneProps = { id: string; channel?: Channel; dmUsername?: string };

function MessagePane({ id, channel, dmUsername }: PaneProps) {
  const chat = useChat();
  const m = useMessages({
    conversationId: id,
    subscribe: chat.subscribe,
    reconnects: chat.reconnects,
    pageSize: chat.config.page_size_default,
  });
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const title = channel ? channel.name : (dmUsername ?? "");

  return (
    <>
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <h1 className="flex min-w-0 items-center gap-2 text-base font-semibold text-slate-900">
          {channel ? <Hash className="size-5 shrink-0 text-slate-400" aria-hidden /> : <Avatar username={title} size="sm" />}
          <span className="truncate">{title}</span>
        </h1>
        <div className="flex items-center gap-2">
          <ConnectionBadge />
          {channel && (
            <button type="button" aria-label="Leave channel" onClick={() => setConfirmingLeave(true)} className="btn-secondary px-3 py-1.5">
              <LogOut className="size-4" aria-hidden />
              <span className="hidden sm:inline">Leave</span>
            </button>
          )}
        </div>
      </header>

      {m.loading && m.messages.length === 0 ? (
        <MessageSkeleton />
      ) : m.error && m.messages.length === 0 ? (
        <Centered>
          <div>
            <p className="font-medium text-slate-800">Could not load messages</p>
            <p className="mt-1 text-sm text-slate-600">{m.error}</p>
            <button type="button" onClick={() => void m.reload()} className="btn-secondary mt-4">
              Try again
            </button>
          </div>
        </Centered>
      ) : (
        <MessageList
          conversationId={id}
          messages={m.messages}
          meId={chat.me.id}
          hasMore={m.hasMore}
          loadingOlder={m.loadingOlder}
          maxLength={chat.config.message_max_length}
          channelId={channel?.id}
          onLoadOlder={() => void m.loadOlder()}
          onEdit={m.edit}
        />
      )}
      {m.olderError && <p className="px-6 pb-2 text-center text-sm text-red-600">{m.olderError}</p>}

      <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
        <Composer
          key={id}
          maxLength={chat.config.message_max_length}
          channelId={channel?.id}
          placeholder={channel ? `Message #${channel.name}` : `Message ${title}`}
          onSubmit={m.send}
        />
      </div>

      {confirmingLeave && channel && (
        <ConfirmLeaveDialog
          channelName={channel.name}
          onClose={() => setConfirmingLeave(false)}
          onConfirm={async () => {
            await apiPost(`/channels/${channel.id}/leave`);
            await chat.refreshLists();
          }}
        />
      )}
    </>
  );
}

export function ConversationView({ id }: { id: string }) {
  const { channels, dms, listsLoaded, listsError } = useChat();
  const dm = dms.find((d) => d.id === id);
  const joined = channels.joined.find((c) => c.id === id);
  const other = channels.others.find((c) => c.id === id);

  if (!listsLoaded) return <MessageSkeleton />;
  if (dm) return <MessagePane key={id} id={id} dmUsername={dm.other_user.username} />;
  if (joined) return <MessagePane key={id} id={id} channel={joined} />;
  if (other) return <JoinPrompt channel={other} />;
  return (
    <Centered>
      <div>
        <p className="font-medium text-slate-800">Conversation not found</p>
        <p className="mt-1 text-sm text-slate-600">{listsError || "It may have been removed, or you may not have access."}</p>
      </div>
    </Centered>
  );
}
