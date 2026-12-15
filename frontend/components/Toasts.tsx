"use client";

import { MessageSquare, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Toast, useChat } from "./ChatProvider";

const AUTO_DISMISS_MS = 5000;

function ToastItem({ toast, onOpen, onDismiss }: { toast: Toast; onOpen: () => void; onDismiss: () => void }) {
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });

  // Only a newer message in the same conversation (a new id) restarts the timer, not a re-render.
  useEffect(() => {
    const timer = setTimeout(() => dismiss.current(), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast.id]);

  return (
    <div role="status" className="pointer-events-auto flex w-80 max-w-[calc(100vw-2rem)] items-start gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg p-2.5 text-left transition hover:bg-slate-50">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-100 text-indigo-600">
          <MessageSquare className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-slate-900">{toast.title}</span>
          <span className="mt-0.5 block break-words text-sm text-slate-600">{toast.preview}</span>
        </span>
      </button>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onDismiss}
        className="grid size-7 shrink-0 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useChat();
  const router = useRouter();
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-50 flex flex-col gap-2">
      {toasts.map((toast) => (
        <ToastItem
          key={toast.conversationId}
          toast={toast}
          onOpen={() => {
            dismissToast(toast.id);
            router.push(`/chat/${toast.conversationId}`);
          }}
          onDismiss={() => dismissToast(toast.id)}
        />
      ))}
    </div>
  );
}
