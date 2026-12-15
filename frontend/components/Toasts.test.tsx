import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { alice, config, FakeWebSocket, makeMessage, stubFetch } from "@/test/fakes";
import { ChatProvider } from "./ChatProvider";
import { Toasts } from "./Toasts";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push, refresh: vi.fn() }) }));

const general = { id: "c-1", name: "general", visibility: "public", is_member: true };

async function setup() {
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  stubFetch({ "GET /api/channels": { joined: [general], others: [] }, "GET /api/dms": [] });
  render(
    <ChatProvider me={alice} config={config}>
      <Toasts />
    </ChatProvider>,
  );
  await vi.waitFor(() => expect(FakeWebSocket.instances.length).toBeGreaterThan(0));
  act(() => FakeWebSocket.last.open());
  await act(async () => {});
}

function receive(text: string) {
  act(() =>
    FakeWebSocket.last.receive({ type: "message.created", conversation_id: "c-1", message: makeMessage(5, { conversation_id: "c-1", text }) }),
  );
}

beforeEach(() => push.mockClear());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Toasts", () => {
  it("announces a new message politely with author, place, and preview", async () => {
    await setup();
    receive("lunch?");
    const toast = screen.getByRole("status");
    expect(toast).toHaveTextContent("bob in #general");
    expect(toast).toHaveTextContent("lunch?");
  });

  it("opens the conversation and goes away when clicked", async () => {
    await setup();
    receive("lunch?");
    await userEvent.click(screen.getByRole("button", { name: /bob in #general/i }));
    expect(push).toHaveBeenCalledWith("/chat/c-1");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("can be dismissed without opening the conversation", async () => {
    await setup();
    receive("lunch?");
    await userEvent.click(screen.getByRole("button", { name: /dismiss/i }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("disappears by itself after a few seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await setup();
    receive("lunch?");
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("keeps its timer when other events re-render it, and restarts for a newer message", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await setup();
    receive("one");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() => FakeWebSocket.last.receive({ type: "read.updated", conversation_id: "other" }));
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    receive("two");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    act(() =>
      FakeWebSocket.last.receive({ type: "message.created", conversation_id: "c-1", message: makeMessage(6, { conversation_id: "c-1", text: "three" }) }),
    );
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("three");
  });
});
