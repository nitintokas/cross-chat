import { act, renderHook, waitFor } from "@testing-library/react";
import { makeMessage, stubFetch } from "@/test/fakes";
import type { ChatEvent } from "./types";
import { useMessages } from "./useMessages";

// Newest first, as the API returns them.
const page = (from: number, to: number, hasMore: boolean, asOf = 10) => ({
  items: Array.from({ length: from - to + 1 }, (_, i) => makeMessage(from - i)),
  as_of: asOf,
  has_more: hasMore,
});

function setup(routes: Record<string, unknown>, initial: { conversationId?: string; reconnects?: number } = {}) {
  const listeners = new Set<(e: ChatEvent) => void>();
  const subscribe = (l: (e: ChatEvent) => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  const emit = (event: ChatEvent) => act(() => listeners.forEach((l) => l(event)));
  const fetchMock = stubFetch(routes);
  const view = renderHook(
    (props: { conversationId: string; reconnects: number }) => useMessages({ ...props, subscribe, pageSize: 5 }),
    { initialProps: { conversationId: initial.conversationId ?? "c-1", reconnects: initial.reconnects ?? 0 } },
  );
  return { ...view, emit, fetchMock };
}

const seqs = (result: { current: { messages: { seq: number }[] } }) => result.current.messages.map((m) => m.seq);

describe("useMessages", () => {
  it("loads the newest page and shows it oldest first", async () => {
    const { result, fetchMock } = setup({ "GET /api/conversations/c-1/messages?limit=5": page(10, 6, true) });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(seqs(result)).toEqual([6, 7, 8, 9, 10]);
    expect(result.current.hasMore).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("loads older pages with skip and the snapshot marker and prepends them", async () => {
    const { result, fetchMock } = setup({
      "GET /api/conversations/c-1/messages?limit=5": page(10, 6, true),
      "GET /api/conversations/c-1/messages?limit=5&skip=5&as_of=10": page(5, 1, false),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadOlder());

    expect(seqs(result)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(result.current.hasMore).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not count live messages in the skip offset", async () => {
    const { result, emit } = setup({
      "GET /api/conversations/c-1/messages?limit=5": page(10, 6, true),
      "GET /api/conversations/c-1/messages?limit=5&skip=5&as_of=10": page(5, 1, false),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    emit({ type: "message.created", conversation_id: "c-1", message: makeMessage(11) as never });
    emit({ type: "message.created", conversation_id: "c-1", message: makeMessage(12) as never });

    await act(() => result.current.loadOlder());

    expect(seqs(result)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("ignores a second loadOlder while one is running", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { result, fetchMock } = setup({
      "GET /api/conversations/c-1/messages?limit=5": page(10, 6, true),
      "GET /api/conversations/c-1/messages?limit=5&skip=5&as_of=10": () => gate.then(() => page(5, 1, false)),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    // The stub returns a promise for the body, so wrap: use two quick calls.
    act(() => {
      void result.current.loadOlder();
      void result.current.loadOlder();
    });
    release();
    await waitFor(() => expect(result.current.loadingOlder).toBe(false));
    const olderCalls = fetchMock.mock.calls.filter(([url]) => String(url).includes("skip=5"));
    expect(olderCalls).toHaveLength(1);
  });

  it("appends a live message once, even if the post response arrives too", async () => {
    const posted = makeMessage(11, { text: "mine" });
    const { result, emit } = setup({
      "GET /api/conversations/c-1/messages?limit=5": page(10, 6, true),
      "POST /api/conversations/c-1/messages": posted,
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    emit({ type: "message.created", conversation_id: "c-1", message: posted as never });
    await act(() => result.current.send("mine", []));

    expect(seqs(result)).toEqual([6, 7, 8, 9, 10, 11]);
  });

  it("replaces an edited message and ignores events for other conversations", async () => {
    const { result, emit } = setup({ "GET /api/conversations/c-1/messages?limit=5": page(10, 6, false) });
    await waitFor(() => expect(result.current.loading).toBe(false));

    emit({ type: "message.updated", conversation_id: "c-1", message: makeMessage(8, { text: "changed", edited: true }) as never });
    emit({ type: "message.created", conversation_id: "other", message: makeMessage(99, { conversation_id: "other" }) as never });

    expect(result.current.messages.find((m) => m.seq === 8)).toMatchObject({ text: "changed", edited: true });
    expect(seqs(result)).toEqual([6, 7, 8, 9, 10]);
  });

  it("refetches the latest page when a live message skips a number", async () => {
    let calls = 0;
    const { result, emit } = setup({
      "GET /api/conversations/c-1/messages?limit=5": () => (++calls === 1 ? page(10, 6, true) : page(14, 10, true, 14)),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    emit({ type: "message.created", conversation_id: "c-1", message: makeMessage(14) as never });

    await waitFor(() => expect(seqs(result)).toEqual([10, 11, 12, 13, 14]));
  });

  it("refetches the latest page after a reconnect", async () => {
    let calls = 0;
    const { result, rerender } = setup({
      "GET /api/conversations/c-1/messages?limit=5": () => (++calls === 1 ? page(10, 6, true) : page(12, 8, true, 12)),
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    rerender({ conversationId: "c-1", reconnects: 1 });

    await waitFor(() => expect(seqs(result)).toEqual([8, 9, 10, 11, 12]));
  });

  it("resets when the conversation changes", async () => {
    const { result, rerender } = setup({
      "GET /api/conversations/c-1/messages?limit=5": page(10, 6, true),
      "GET /api/conversations/c-2/messages?limit=5": { items: [makeMessage(1, { conversation_id: "c-2" })], as_of: 1, has_more: false },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    rerender({ conversationId: "c-2", reconnects: 0 });

    expect(result.current.messages).toEqual([]);
    await waitFor(() => expect(seqs(result)).toEqual([1]));
  });

  it("surfaces a load error", async () => {
    const { result } = setup({ "GET /api/conversations/c-1/messages?limit=5": { __status: 403, detail: "You must join this channel first" } });
    await waitFor(() => expect(result.current.error).toBe("You must join this channel first"));
    expect(result.current.loading).toBe(false);
  });

  it("edits a message through the API and replaces it", async () => {
    const edited = makeMessage(8, { text: "fixed", edited: true });
    const { result } = setup({
      "GET /api/conversations/c-1/messages?limit=5": page(10, 6, false),
      "PATCH /api/conversations/c-1/messages/m-8": edited,
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.edit("m-8", "fixed", []));

    expect(result.current.messages.find((m) => m.id === "m-8")?.text).toBe("fixed");
  });
});
