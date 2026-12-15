"use client";

import { Hash, LogOut, MessageSquarePlus, MessagesSquare, Plus, Search } from "lucide-react";
import Link from "next/link";
import type { Channel, ChannelList, Dm, UserPublic } from "@/lib/types";
import { Avatar } from "./Avatar";

type SidebarProps = {
  me: UserPublic;
  channels: ChannelList;
  dms: Dm[];
  activeId?: string;
  /** Unread messages per conversation id. Missing means none. */
  unread?: Record<string, number>;
  onNewChannel: () => void;
  onNewDm: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
  onNavigate?: () => void;
};

function itemClass(active: boolean, muted = false, unread = false) {
  const base = "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition";
  if (active) return `${base} bg-sidebar-active font-medium text-white`;
  if (unread) return `${base} font-semibold text-white hover:bg-sidebar-hover`;
  return `${base} ${muted ? "text-slate-400" : "text-slate-200"} hover:bg-sidebar-hover hover:text-white`;
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  const shown = count > 99 ? "99+" : String(count);
  return (
    <span
      aria-label={`${shown} unread ${count === 1 ? "message" : "messages"}`}
      className="ml-auto min-w-5 shrink-0 rounded-full bg-indigo-500 px-1.5 py-0.5 text-center text-xs font-semibold leading-none text-white"
    >
      {shown}
    </span>
  );
}

function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-1 mt-5 flex items-center justify-between px-2.5">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h2>
      {action}
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-sidebar-hover hover:text-white"
    >
      {children}
    </button>
  );
}

function ChannelLink({
  channel,
  active,
  muted,
  unread = 0,
  onNavigate,
}: {
  channel: Channel;
  active: boolean;
  muted?: boolean;
  unread?: number;
  onNavigate?: () => void;
}) {
  return (
    <li>
      <Link
        href={`/chat/${channel.id}`}
        aria-current={active ? "page" : undefined}
        data-unread={unread > 0 ? "true" : undefined}
        onClick={onNavigate}
        className={itemClass(active, muted, unread > 0)}
      >
        <Hash className="size-4 shrink-0 opacity-70" aria-hidden />
        <span className="truncate">{channel.name}</span>
        <UnreadBadge count={unread} />
      </Link>
    </li>
  );
}

export function Sidebar({ me, channels, dms, activeId, unread = {}, onNewChannel, onNewDm, onOpenSearch, onLogout, onNavigate }: SidebarProps) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-slate-200">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <span className="grid size-8 place-items-center rounded-lg bg-indigo-500 text-white">
          <MessagesSquare className="size-4" aria-hidden />
        </span>
        <span className="text-base font-semibold text-white">Cross Chat</span>
      </div>

      <div className="px-3">
        <button
          type="button"
          aria-label="Search messages"
          onClick={onOpenSearch}
          className="flex w-full items-center gap-2 rounded-md bg-sidebar-hover px-3 py-2 text-sm text-slate-400 transition hover:text-slate-200"
        >
          <Search className="size-4" aria-hidden />
          Search messages
        </button>
      </div>

      <nav aria-label="Conversations" className="mt-1 flex-1 overflow-y-auto px-3 pb-4">
        <SectionHeader
          title="Channels"
          action={
            <IconButton label="Create channel" onClick={onNewChannel}>
              <Plus className="size-4" aria-hidden />
            </IconButton>
          }
        />
        {channels.joined.length === 0 ? (
          <p className="px-2.5 py-1.5 text-sm text-slate-400">You have not joined any channels yet.</p>
        ) : (
          <ul aria-label="Your channels" className="space-y-0.5">
            {channels.joined.map((channel) => (
              <ChannelLink key={channel.id} channel={channel} active={channel.id === activeId} unread={unread[channel.id]} onNavigate={onNavigate} />
            ))}
          </ul>
        )}

        {channels.others.length > 0 && (
          <>
            <SectionHeader title="Other channels" />
            <ul aria-label="Other channels" className="space-y-0.5">
              {channels.others.map((channel) => (
                <ChannelLink key={channel.id} channel={channel} active={channel.id === activeId} muted onNavigate={onNavigate} />
              ))}
            </ul>
          </>
        )}

        <SectionHeader
          title="Direct messages"
          action={
            <IconButton label="New direct message" onClick={onNewDm}>
              <MessageSquarePlus className="size-4" aria-hidden />
            </IconButton>
          }
        />
        {dms.length === 0 ? (
          <p className="px-2.5 py-1.5 text-sm text-slate-400">No direct messages yet.</p>
        ) : (
          <ul aria-label="Direct messages" className="space-y-0.5">
            {dms.map((dm) => (
              <li key={dm.id}>
                <Link
                  href={`/chat/${dm.id}`}
                  aria-current={dm.id === activeId ? "page" : undefined}
                  data-unread={(unread[dm.id] ?? 0) > 0 ? "true" : undefined}
                  onClick={onNavigate}
                  className={itemClass(dm.id === activeId, false, (unread[dm.id] ?? 0) > 0)}
                >
                  <Avatar username={dm.other_user.username} size="sm" />
                  <span className="truncate">{dm.other_user.username}</span>
                  <UnreadBadge count={unread[dm.id] ?? 0} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </nav>

      <div className="flex items-center gap-3 border-t border-slate-800 px-4 py-3">
        <Avatar username={me.username} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">{me.username}</span>
        <IconButton label="Log out" onClick={onLogout}>
          <LogOut className="size-4" aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
