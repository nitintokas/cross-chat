"use client";

import { Hash, Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { apiGet } from "@/lib/api";
import { formatFull } from "@/lib/format";
import type { SearchItem, SearchPage } from "@/lib/types";
import { Modal } from "./Modal";

const PAGE = 20;
const DEBOUNCE_MS = 300;

export function SearchPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const term = query.trim();

  async function run(skip: number) {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const url = `/search?q=${encodeURIComponent(term)}&limit=${PAGE}${skip ? `&skip=${skip}` : ""}`;
      const page = await apiGet<SearchPage>(url);
      if (id !== requestId.current) return;
      setItems((current) => (skip ? [...current, ...page.items] : page.items));
      setHasMore(page.has_more);
      setSearched(true);
    } catch (err) {
      if (id === requestId.current) setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (!term) {
      requestId.current += 1;
      setItems([]);
      setHasMore(false);
      setSearched(false);
      setError("");
      setLoading(false);
      return;
    }
    const timer = setTimeout(() => void run(0), DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  function open(item: SearchItem) {
    router.push(`/chat/${item.conversation.id}`);
    onClose();
  }

  return (
    <Modal title="Search messages" onClose={onClose} wide>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          aria-label="Search messages"
          autoFocus
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by word"
          className="field pl-9"
        />
      </div>

      <div className="mt-4 max-h-[50vh] overflow-y-auto">
        {error && (
          <p role="alert" className="py-3 text-sm text-red-600">
            {error}
          </p>
        )}
        {!term && <p className="py-8 text-center text-sm text-slate-500">Search the channels you have joined and your direct messages.</p>}
        {term && loading && items.length === 0 && (
          <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Searching…
          </p>
        )}
        {term && searched && !loading && !error && items.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-500">No messages match “{term}”.</p>
        )}

        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.message.id}>
              <button type="button" onClick={() => open(item)} className="block w-full rounded-lg px-3 py-3 text-left transition hover:bg-slate-50">
                <span className="flex items-center justify-between gap-3 text-xs text-slate-500">
                  <span className="flex items-center gap-1 font-medium text-slate-700">
                    {item.conversation.type === "channel" ? (
                      <>
                        <Hash className="size-3.5" aria-hidden />
                        <span>#{item.conversation.name}</span>
                      </>
                    ) : (
                      <span>Direct message with {item.conversation.other_user?.username}</span>
                    )}
                  </span>
                  <time dateTime={item.message.created_at}>{formatFull(item.message.created_at)}</time>
                </span>
                <span className="mt-1 block text-sm text-slate-900">
                  <span className="font-semibold">{item.message.author.username}</span>
                </span>
                <span className="mt-0.5 line-clamp-2 block whitespace-pre-wrap break-words text-sm text-slate-700">{item.message.text}</span>
              </button>
            </li>
          ))}
        </ul>

        {hasMore && (
          <div className="py-3 text-center">
            <button type="button" onClick={() => void run(items.length)} disabled={loading} className="btn-secondary">
              {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Load more
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
