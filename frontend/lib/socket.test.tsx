import { act, renderHook } from "@testing-library/react";
import { FakeWebSocket } from "@/test/fakes";
import { useChatSocket } from "./socket";

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  const handlers = { onEvent: vi.fn(), onOpen: vi.fn(), onSessionExpired: vi.fn(), onStatus: vi.fn() };
  const view = renderHook(() => useChatSocket(handlers));
  return { handlers, ...view };
}

describe("useChatSocket", () => {
  it("connects to the websocket url and reports a first open", () => {
    const { handlers } = setup();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(FakeWebSocket.last.url).toMatch(/\/api\/ws$/);
    act(() => FakeWebSocket.last.open());
    expect(handlers.onOpen).toHaveBeenCalledWith(false);
    expect(handlers.onStatus).toHaveBeenLastCalledWith("open");
  });

  it("passes parsed events on and ignores malformed frames", () => {
    const { handlers } = setup();
    act(() => FakeWebSocket.last.open());
    act(() => FakeWebSocket.last.receive({ type: "membership.changed", conversation_id: "c", joined: true }));
    act(() => FakeWebSocket.last.onmessage?.({ data: "not json" }));
    expect(handlers.onEvent).toHaveBeenCalledTimes(1);
    expect(handlers.onEvent).toHaveBeenCalledWith({ type: "membership.changed", conversation_id: "c", joined: true });
  });

  it("reconnects with a growing delay and reports reconnects", () => {
    const { handlers } = setup();
    act(() => FakeWebSocket.last.open());
    act(() => FakeWebSocket.last.serverClose(1006));
    expect(handlers.onStatus).toHaveBeenLastCalledWith("closed");

    act(() => vi.advanceTimersByTime(999));
    expect(FakeWebSocket.instances).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeWebSocket.instances).toHaveLength(2);

    // second failure before opening waits twice as long
    act(() => FakeWebSocket.last.serverClose(1006));
    act(() => vi.advanceTimersByTime(1999));
    expect(FakeWebSocket.instances).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(FakeWebSocket.instances).toHaveLength(3);

    act(() => FakeWebSocket.last.open());
    expect(handlers.onOpen).toHaveBeenLastCalledWith(true);
  });

  it("does not reconnect after the session ended (4401)", () => {
    const { handlers } = setup();
    act(() => FakeWebSocket.last.open());
    act(() => FakeWebSocket.last.serverClose(4401));
    act(() => vi.advanceTimersByTime(60_000));
    expect(handlers.onSessionExpired).toHaveBeenCalledTimes(1);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("closes and stops reconnecting when unmounted", () => {
    const { unmount } = setup();
    const socket = FakeWebSocket.last;
    unmount();
    expect(socket.closed).toBe(true);
    act(() => socket.serverClose(1006));
    act(() => vi.advanceTimersByTime(60_000));
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});
