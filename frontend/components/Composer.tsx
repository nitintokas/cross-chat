"use client";

import { Loader2, SendHorizontal } from "lucide-react";
import { KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ApiError, apiGet } from "@/lib/api";
import type { Mention, UserPublic } from "@/lib/types";

type ComposerProps = {
  maxLength: number;
  onSubmit: (text: string, mentions: Mention[]) => Promise<void>;
  placeholder?: string;
  /** Channel whose members can be tagged. Leave undefined in direct messages (no tags). */
  channelId?: string;
  initialText?: string;
  initialMentions?: Mention[];
  submitLabel?: string;
  ariaLabel?: string;
  onCancel?: () => void;
  autoFocus?: boolean;
};

const MENTION_QUERY = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{0,32})$/;

function usernameInText(username: string, text: string) {
  const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_])@${escaped}(?![A-Za-z0-9_])`, "i").test(text);
}

const TAG_LOOKUP_DELAY_MS = 200;

export function Composer({
  maxLength,
  onSubmit,
  placeholder = "Write a message",
  channelId,
  initialText = "",
  initialMentions = [],
  submitLabel = "Send",
  ariaLabel = "Message",
  onCancel,
  autoFocus,
}: ComposerProps) {
  const [text, setText] = useState(initialText);
  const [mentions, setMentions] = useState<Mention[]>(initialMentions);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [suggestions, setSuggestions] = useState<UserPublic[]>([]);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState<{ start: number; q: string } | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const requestId = useRef(0);
  const pendingCaret = useRef<number | null>(null);
  const listId = useId();

  const remaining = maxLength - text.length;
  const tooLong = remaining < 0;
  const empty = text.trim().length === 0;
  const blocked = empty || tooLong || pending;
  const pickerOpen = query !== null && suggestions.length > 0;

  // Look up suggestions for the @name being typed.
  useEffect(() => {
    if (!channelId || query === null) {
      setSuggestions([]);
      return;
    }
    // Wait for a pause in typing, so a whole name is one lookup instead of one per letter.
    const timer = setTimeout(() => {
      const id = ++requestId.current;
      apiGet<UserPublic[]>(`/channels/${channelId}/members?q=${encodeURIComponent(query.q)}`)
        .then((users) => {
          if (id !== requestId.current) return;
          setSuggestions(users);
          setActive(0);
        })
        .catch(() => {
          if (id === requestId.current) setSuggestions([]);
        });
    }, TAG_LOOKUP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [channelId, query]);

  // Put the caret after an inserted tag as soon as the new text is rendered (not a frame later,
  // which could move it while the user is already typing again).
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el || pendingCaret.current === null) return;
    el.focus();
    el.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [text]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  function updateQuery(value: string, caret: number) {
    if (!channelId) return;
    const match = MENTION_QUERY.exec(value.slice(0, caret));
    setQuery(match ? { start: caret - match[2].length - 1, q: match[2] } : null);
  }

  function pick(user: UserPublic) {
    if (!query) return;
    const el = boxRef.current;
    const caret = el?.selectionStart ?? text.length;
    const next = `${text.slice(0, query.start)}@${user.username} ${text.slice(caret)}`;
    setText(next);
    setMentions((current) =>
      current.some((m) => m.user_id === user.id) ? current : [...current, { user_id: user.id, username: user.username }],
    );
    setQuery(null);
    setSuggestions([]);
    pendingCaret.current = query.start + user.username.length + 2;
  }

  async function submit() {
    if (blocked) return;
    const body = text.trimEnd();
    const used = mentions.filter((m) => usernameInText(m.username, body));
    setPending(true);
    setError("");
    try {
      await onSubmit(body, used);
      if (!onCancel) {
        setText("");
        setMentions([]);
      }
      setQuery(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the message");
    } finally {
      setPending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (pickerOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((i) => (i + 1) % suggestions.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(suggestions[active]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setQuery(null);
        return;
      }
    }
    if (event.key === "Escape" && onCancel) {
      onCancel();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <div className="relative">
      {pickerOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggested people"
          className="absolute bottom-full left-0 z-10 mb-2 max-h-56 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          {suggestions.map((user, index) => (
            <li
              key={user.id}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(user);
              }}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer px-3 py-1.5 text-sm ${index === active ? "bg-indigo-50 text-indigo-700" : "text-slate-700"}`}
            >
              @{user.username}
            </li>
          ))}
        </ul>
      )}

      <div className={`rounded-xl border bg-white shadow-sm transition focus-within:ring-2 ${tooLong ? "border-red-400 focus-within:ring-red-200" : "border-slate-300 focus-within:border-indigo-500 focus-within:ring-indigo-200"}`}>
        <textarea
          ref={boxRef}
          aria-label={ariaLabel}
          aria-controls={pickerOpen ? listId : undefined}
          value={text}
          rows={1}
          autoFocus={autoFocus}
          placeholder={placeholder}
          onChange={(event) => {
            setText(event.target.value);
            updateQuery(event.target.value, event.target.selectionStart);
          }}
          onClick={(event) => updateQuery(text, event.currentTarget.selectionStart)}
          onKeyDown={onKeyDown}
          className="block max-h-40 w-full resize-none rounded-t-xl bg-transparent px-3.5 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
        />
        <div className="flex items-center justify-between gap-3 px-2.5 pb-2.5">
          <div className="min-w-0 text-xs">
            {tooLong ? (
              <span className="text-red-600">Message is too long</span>
            ) : (
              <span className="text-slate-400">{channelId ? "Type @ to tag someone. " : ""}Shift+Enter for a new line</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {text.length >= maxLength * 0.8 && (
              <span className={`text-xs tabular-nums ${tooLong ? "font-medium text-red-600" : "text-slate-500"}`}>{remaining}</span>
            )}
            {onCancel && (
              <button type="button" onClick={onCancel} className="btn-secondary px-3 py-1.5">
                Cancel
              </button>
            )}
            <button type="button" onClick={() => void submit()} disabled={blocked} className="btn-primary px-3 py-1.5">
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <SendHorizontal className="size-4" aria-hidden />}
              {submitLabel}
            </button>
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
