"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiGet, apiPost } from "@/lib/api";
import type { Dm, UserPublic } from "@/lib/types";
import { Avatar } from "./Avatar";
import { Modal } from "./Modal";

export function StartDmDialog({ onStarted, onClose }: { onStarted: (dm: Dm) => Promise<void> | void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<UserPublic[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const term = query.trim();

  useEffect(() => {
    if (!term) {
      requestId.current += 1;
      setPeople([]);
      setSearched(false);
      return;
    }
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const found = await apiGet<UserPublic[]>(`/users?q=${encodeURIComponent(term)}`);
        if (id !== requestId.current) return;
        setPeople(found);
        setSearched(true);
        setError("");
      } catch (err) {
        if (id === requestId.current) setError(err instanceof Error ? err.message : "Search failed");
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [term]);

  async function start(user: UserPublic) {
    setError("");
    try {
      const dm = await apiPost<Dm>("/dms", { user_id: user.id });
      await onStarted(dm);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the conversation");
    }
  }

  return (
    <Modal title="New direct message" onClose={onClose}>
      <div className="mt-4">
        <label htmlFor="dm-search" className="mb-1.5 block text-sm font-medium text-slate-700">
          Find a person
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            id="dm-search"
            autoFocus
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Start typing a username"
            className="field pl-9"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
        {people.map((user) => (
          <li key={user.id}>
            <button type="button" onClick={() => void start(user)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-800 transition hover:bg-slate-100">
              <Avatar username={user.username} size="sm" />
              {user.username}
            </button>
          </li>
        ))}
      </ul>
      {searched && people.length === 0 && !error && <p className="py-4 text-center text-sm text-slate-500">No one found.</p>}
    </Modal>
  );
}
