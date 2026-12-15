import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { alice, config, FakeWebSocket, makeMessage, stubFetch } from "@/test/fakes";
import { ChatProvider, useChat } from "./ChatProvider";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const general = { id: "c-1", name: "general", visibility: "public", is_member: true, unread_count: 0 };
const design = { id: "c-3", name: "design", visibility: "public", is_member: true, unread_count: 2 };
const dm = { id: "d-1", other_user: { id: "u-bob", username: "bob" }, unread_count: 1 };

function Probe() {
  const chat = useChat();
  return (
    <div>
      <output data-testid="unread">{JSON.stringify(chat.unread)}</output>
      <output data-testid="total">{chat.totalUnread}</output>
      <output data-testid="toasts">{chat.toasts.map((t) => `${t.conversationId}|${t.title}|${t.preview}`).join(";")}</output>
      <button onClick={() => chat.setActiveConversation("c-1")}>open c-1</button>
      <button onClick={() => chat.setActiveConversation("c-3")}>open c-3</button>
      <button onClick={() => chat.setActiveConversation(undefined)}>close</button>
    </div>
  );
}

function unread() {
  return JSON.parse(screen.getByTestId("unread").textContent || "{}") as Record<string, number>;
}

function setup(routes: Record<string, unknown> = {}, lists = { joined: [general, design], dms: [dm] }) {
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  const fetchMock = stubFetch({
    "GET /api/channels": { joined: lists.joined, others: [] },
    "GET /api/dms": lists.dms,
    "POST /api/conversations/c-1/read": null,
    "POST /api/conversations/c-3/read": null,
    "POST /api/conversations/d-1/read": null,
    ...routes,
  });
  render(
    <ChatProvider me={alice} config={config}>
      <Probe />
    </ChatProvider>,
  );
  return fetchMock;
}

async function ready() {
  await waitFor(() => expect(unread()).toEqual({ "c-3": 2, "d-1": 1 }));
  act(() => FakeWebSocket.last.open());
}

function created(conversationId: string, seq: number, overrides: Record<string, unknown> = {}) {
  act(() =>
    FakeWebSocket.last.receive({
      type: "message.created",
      conversation_id: conversationId,
      message: makeMessage(seq, { conversation_id: conversationId, ...overrides }),
    }),
  );
}

function readCalls(fetchMock: ReturnType<typeof stubFetch>, id: string) {
  return fetchMock.mock.calls.filter(([url, init]) => url === `/api/conversations/${id}/read` && init?.method === "POST");
}

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  setVisibility("visible");
  document.title = "Cross Chat";
});
afterEach(() => vi.unstubAllGlobals());

describe("unread counters", () => {
  it("start from the counts the server returns, and add up to a total", async () => {
    setup();
    await ready();
    expect(screen.getByTestId("total")).toHaveTextContent("3");
  });

  it("count a message from someone else in a conversation that is not open", async () => {
    setup();
    await ready();
    created("c-1", 5);
    expect(unread()["c-1"]).toBe(1);
    created("c-1", 6);
    expect(unread()["c-1"]).toBe(2);
    created("d-1", 7);
    expect(unread()["d-1"]).toBe(2);
  });

  it("ignore the user's own messages and edits", async () => {
    setup();
    await ready();
    created("c-1", 5, { author: { id: alice.id, username: alice.username } });
    act(() =>
      FakeWebSocket.last.receive({ type: "message.updated", conversation_id: "c-1", message: makeMessage(1, { conversation_id: "c-1", edited: true }) }),
    );
    expect(unread()["c-1"]).toBeUndefined();
  });

  it("stay at zero for the open conversation and tell the server it was read", async () => {
    const fetchMock = setup();
    await ready();
    await userEvent.click(screen.getByText("open c-1"));
    created("c-1", 5);
    await waitFor(() => expect(readCalls(fetchMock, "c-1")).toHaveLength(1));
    expect(unread()["c-1"] ?? 0).toBe(0);
  });

  it("clear when the conversation is opened and call the read endpoint once", async () => {
    const fetchMock = setup();
    await ready();
    await userEvent.click(screen.getByText("open c-3"));
    await waitFor(() => expect(unread()["c-3"] ?? 0).toBe(0));
    expect(readCalls(fetchMock, "c-3")).toHaveLength(1);
    expect(unread()["d-1"]).toBe(1);
  });

  it("do not call the read endpoint when opening a conversation with nothing unread", async () => {
    const fetchMock = setup();
    await ready();
    await userEvent.click(screen.getByText("open c-1"));
    expect(readCalls(fetchMock, "c-1")).toHaveLength(0);
  });

  it("keep counting while the tab is hidden and clear when the tab is shown again", async () => {
    const fetchMock = setup();
    await ready();
    await userEvent.click(screen.getByText("open c-1"));
    setVisibility("hidden");
    created("c-1", 5);
    expect(unread()["c-1"]).toBe(1);
    expect(readCalls(fetchMock, "c-1")).toHaveLength(0);

    setVisibility("visible");
    await waitFor(() => expect(unread()["c-1"] ?? 0).toBe(0));
    expect(readCalls(fetchMock, "c-1")).toHaveLength(1);
  });

  it("clear when the user's other tab reads the conversation", async () => {
    setup();
    await ready();
    act(() => FakeWebSocket.last.receive({ type: "read.updated", conversation_id: "c-3" }));
    expect(unread()["c-3"] ?? 0).toBe(0);
  });

  it("survive a failed read call and are cleared locally", async () => {
    setup({ "POST /api/conversations/c-3/read": { __status: 500, detail: "boom" } });
    await ready();
    await userEvent.click(screen.getByText("open c-3"));
    await waitFor(() => expect(unread()["c-3"] ?? 0).toBe(0));
  });

  it("are restored from the server after the lists reload", async () => {
    let counts = 2;
    setup({ "GET /api/channels": () => ({ joined: [general, { ...design, unread_count: counts }], others: [] }) });
    await ready();
    counts = 5;
    // An event for a channel the lists do not show yet makes them reload, which restores the server counts.
    act(() => FakeWebSocket.last.receive({ type: "membership.changed", conversation_id: "c-9", joined: true }));
    await waitFor(() => expect(unread()["c-3"]).toBe(5));
  });
});

describe("tab title", () => {
  it("shows the total unread count, and nothing when everything is read", async () => {
    setup();
    await ready();
    await waitFor(() => expect(document.title).toBe("(3) Cross Chat"));
    act(() => FakeWebSocket.last.receive({ type: "read.updated", conversation_id: "c-3" }));
    act(() => FakeWebSocket.last.receive({ type: "read.updated", conversation_id: "d-1" }));
    await waitFor(() => expect(document.title).toBe("Cross Chat"));
  });
});

describe("toasts", () => {
  it("show who wrote it, where, and a preview, for a conversation that is not open", async () => {
    setup();
    await ready();
    created("c-1", 5, { text: "see you at noon" });
    expect(screen.getByTestId("toasts")).toHaveTextContent("c-1|bob in #general|see you at noon");
  });

  it("name the person for a direct message", async () => {
    setup();
    await ready();
    created("d-1", 5, { text: "psst" });
    expect(screen.getByTestId("toasts")).toHaveTextContent("d-1|bob|psst");
  });

  it("do not show for the open conversation or for the user's own messages", async () => {
    setup();
    await ready();
    await userEvent.click(screen.getByText("open c-1"));
    created("c-1", 5);
    created("c-3", 6, { author: { id: alice.id, username: alice.username } });
    expect(screen.getByTestId("toasts")).toBeEmptyDOMElement();
  });

  it("show for other conversations while one is open, and show one per conversation, newest text", async () => {
    setup();
    await ready();
    await userEvent.click(screen.getByText("open c-1"));
    created("c-3", 5, { text: "first" });
    created("c-3", 6, { text: "second" });
    expect(screen.getByTestId("toasts")).toHaveTextContent(/^c-3\|bob in #design\|second$/);
  });

  it("never show more than 3 at once", async () => {
    const many = [1, 2, 3, 4].map((n) => ({ id: `c-${n + 10}`, name: `room${n}`, visibility: "public", is_member: true, unread_count: 0 }));
    setup({}, { joined: [general, design, ...many], dms: [dm] });
    await waitFor(() => expect(unread()).toEqual({ "c-3": 2, "d-1": 1 }));
    act(() => FakeWebSocket.last.open());
    many.forEach((c, i) => created(c.id, i + 1));
    const shown = screen.getByTestId("toasts").textContent!.split(";");
    expect(shown).toHaveLength(3);
    expect(shown[2]).toContain("room4");
    expect(shown[0]).toContain("room2");
  });

  it("cut a long preview", async () => {
    setup();
    await ready();
    created("c-1", 5, { text: "x".repeat(300) });
    expect(screen.getByTestId("toasts").textContent!.length).toBeLessThan(150);
  });
});
