"use client";

import { Menu, MessagesSquare } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { apiPost } from "@/lib/api";
import type { Channel, Dm } from "@/lib/types";
import { useChat } from "./ChatProvider";
import { CreateChannelDialog } from "./CreateChannelDialog";
import { SearchPanel } from "./SearchPanel";
import { Sidebar } from "./Sidebar";
import { StartDmDialog } from "./StartDmDialog";
import { Toasts } from "./Toasts";

type Dialog = "channel" | "dm" | "search" | null;

export function ChatShell({ children }: { children: ReactNode }) {
  const chat = useChat();
  const router = useRouter();
  const pathname = usePathname();
  const activeId = pathname?.split("/")[2];
  const { setActiveConversation } = chat;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setActiveConversation(activeId);
    return () => setActiveConversation(undefined);
  }, [activeId, setActiveConversation]);

  async function createChannel(name: string) {
    const channel = await apiPost<Channel>("/channels", { name });
    await chat.refreshLists();
    router.push(`/chat/${channel.id}`);
  }

  async function dmStarted(dm: Dm) {
    await chat.refreshLists();
    router.push(`/chat/${dm.id}`);
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-white">
      {drawerOpen && <div className="fixed inset-0 z-30 bg-slate-900/50 md:hidden" onClick={() => setDrawerOpen(false)} aria-hidden />}
      <aside
        data-open={drawerOpen}
        className={`fixed inset-y-0 left-0 z-40 w-72 shrink-0 transition-transform duration-200 md:static md:translate-x-0 ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <Sidebar
          me={chat.me}
          channels={chat.channels}
          dms={chat.dms}
          activeId={activeId}
          unread={chat.unread}
          onNavigate={() => setDrawerOpen(false)}
          onNewChannel={() => setDialog("channel")}
          onNewDm={() => setDialog("dm")}
          onOpenSearch={() => {
            setDrawerOpen(false);
            setDialog("search");
          }}
          onLogout={() => void chat.logout()}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <button type="button" aria-label="Open conversations" onClick={() => setDrawerOpen(true)} className="grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
            <Menu className="size-5" aria-hidden />
          </button>
          <span className="flex items-center gap-2 font-semibold text-slate-900">
            <MessagesSquare className="size-4 text-indigo-600" aria-hidden />
            Cross Chat
          </span>
        </div>
        <main className="flex min-h-0 flex-1 flex-col bg-white">{children}</main>
      </div>

      <Toasts />
      {dialog === "channel" && <CreateChannelDialog onCreate={createChannel} onClose={() => setDialog(null)} />}
      {dialog === "dm" && <StartDmDialog onStarted={dmStarted} onClose={() => setDialog(null)} />}
      {dialog === "search" && <SearchPanel onClose={() => setDialog(null)} />}
    </div>
  );
}
