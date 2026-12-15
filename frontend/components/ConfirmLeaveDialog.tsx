"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { Modal } from "./Modal";

export function ConfirmLeaveDialog({ channelName, onConfirm, onClose }: { channelName: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setPending(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave the channel");
      setPending(false);
    }
  }

  return (
    <Modal title={`Leave #${channelName}?`} onClose={onClose}>
      <p className="mt-2 text-sm text-slate-600">
        You will stop receiving its messages and cannot read or post until you join again. Your earlier messages stay in the channel.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn-secondary">
          Cancel
        </button>
        <button type="button" onClick={() => void confirm()} disabled={pending} className="btn-danger">
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Leave
        </button>
      </div>
    </Modal>
  );
}
