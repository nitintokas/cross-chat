"use client";

import { Hash, Loader2 } from "lucide-react";
import { FormEvent, useState } from "react";
import { ApiError } from "@/lib/api";
import { Modal } from "./Modal";

export function CreateChannelDialog({ onCreate, onClose }: { onCreate: (name: string) => Promise<void>; onClose: () => void }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name) return setError("Enter a channel name.");
    if (name.length > 80) return setError("Channel names must be 80 characters or fewer.");

    setError("");
    setPending(true);
    try {
      await onCreate(name);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the channel");
      setPending(false);
    }
  }

  return (
    <Modal title="Create a channel" onClose={onClose}>
      <p className="mt-1 text-sm text-slate-600">Channels are public. Anyone can find and join them.</p>
      <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-slate-700">
            Channel name
          </label>
          <div className="relative">
            <Hash className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input id="name" name="name" autoFocus autoComplete="off" placeholder="e.g. design" className={`field pl-9 ${error ? "field-error" : ""}`} />
          </div>
          {error && (
            <p role="alert" className="mt-1.5 text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="btn-primary">
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Create
          </button>
        </div>
      </form>
    </Modal>
  );
}
