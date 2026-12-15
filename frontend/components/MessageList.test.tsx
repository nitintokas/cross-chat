import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeMessage } from "@/test/fakes";
import type { Message } from "@/lib/types";
import { MessageList } from "./MessageList";

// jsdom has no layout, so scroll geometry is faked per test.
const layout = { scrollHeight: 1000, clientHeight: 400 };
let observers: { callback: IntersectionObserverCallback; disconnected: boolean }[] = [];

beforeEach(() => {
  layout.scrollHeight = 1000;
  layout.clientHeight = 400;
  observers = [];
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => layout.scrollHeight });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => layout.clientHeight });
  Object.defineProperty(HTMLElement.prototype, "scrollTop", {
    configurable: true,
    get() {
      return (this as { __top?: number }).__top ?? 0;
    },
    set(value: number) {
      (this as { __top?: number }).__top = value;
    },
  });
  HTMLElement.prototype.scrollTo = function (this: HTMLElement, options?: ScrollToOptions | number) {
    this.scrollTop = typeof options === "object" ? (options.top ?? 0) : 0;
  } as never;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      entry: { callback: IntersectionObserverCallback; disconnected: boolean };
      constructor(callback: IntersectionObserverCallback) {
        this.entry = { callback, disconnected: false };
        observers.push(this.entry);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        this.entry.disconnected = true;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const msgs = (from: number, to: number): Message[] =>
  Array.from({ length: to - from + 1 }, (_, i) => makeMessage(from + i) as unknown as Message);

type Props = React.ComponentProps<typeof MessageList>;
function props(overrides: Partial<Props> = {}): Props {
  return {
    conversationId: "c-1",
    messages: msgs(5, 6),
    meId: "u-alice",
    hasMore: true,
    loadingOlder: false,
    maxLength: 4000,
    channelId: "c-1",
    onLoadOlder: vi.fn(),
    onEdit: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

const scroller = () => screen.getByTestId("message-scroll");
const reachTop = () => act(() => observers.filter((o) => !o.disconnected).at(-1)!.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));

describe("MessageList", () => {
  it("opens scrolled to the bottom", () => {
    render(<MessageList {...props()} />);
    expect(scroller().scrollTop).toBe(1000);
  });

  it("asks for older messages when the top is reached", () => {
    const p = props();
    render(<MessageList {...p} />);
    reachTop();
    expect(p.onLoadOlder).toHaveBeenCalledTimes(1);
  });

  it("does not ask while loading or when there is nothing older", () => {
    const loading = props({ loadingOlder: true });
    const { unmount } = render(<MessageList {...loading} />);
    reachTop();
    expect(loading.onLoadOlder).not.toHaveBeenCalled();
    unmount();

    const done = props({ hasMore: false });
    render(<MessageList {...done} />);
    reachTop();
    expect(done.onLoadOlder).not.toHaveBeenCalled();
  });

  it("shows a loading indicator while older messages load", () => {
    render(<MessageList {...props({ loadingOlder: true })} />);
    expect(screen.getByRole("status")).toHaveTextContent(/loading older messages/i);
  });

  it("says when the beginning of the conversation is reached", () => {
    render(<MessageList {...props({ hasMore: false })} />);
    expect(screen.getByText(/beginning of this conversation/i)).toBeInTheDocument();
  });

  it("keeps the reader's place when older messages are added above", () => {
    const { rerender } = render(<MessageList {...props({ messages: msgs(5, 6) })} />);
    scroller().scrollTop = 0; // reader is at the top
    layout.scrollHeight = 1600; // 600px of older messages were added
    rerender(<MessageList {...props({ messages: msgs(1, 6) })} />);
    expect(scroller().scrollTop).toBe(600);
  });

  it("stays pinned to the bottom for a new message when already at the bottom", () => {
    const { rerender } = render(<MessageList {...props({ messages: msgs(5, 6) })} />);
    scroller().scrollTop = 600; // 1000 - 400: at the bottom
    layout.scrollHeight = 1100;
    rerender(<MessageList {...props({ messages: msgs(5, 7) })} />);
    expect(scroller().scrollTop).toBe(1100);
    expect(screen.queryByRole("button", { name: /new messages/i })).not.toBeInTheDocument();
  });

  it("does not move the view for a new message while reading older ones, and offers a jump", async () => {
    const { rerender } = render(<MessageList {...props({ messages: msgs(5, 6) })} />);
    scroller().scrollTop = 100; // reading older messages
    layout.scrollHeight = 1100;
    rerender(<MessageList {...props({ messages: msgs(5, 7) })} />);
    expect(scroller().scrollTop).toBe(100);

    const jump = screen.getByRole("button", { name: /new messages/i });
    await userEvent.click(jump);
    expect(scroller().scrollTop).toBe(1100);
    expect(screen.queryByRole("button", { name: /new messages/i })).not.toBeInTheDocument();
  });

  it("always scrolls down for the user's own new message", () => {
    const { rerender } = render(<MessageList {...props({ messages: msgs(5, 6) })} />);
    scroller().scrollTop = 100;
    layout.scrollHeight = 1100;
    const mine = makeMessage(7, { author: { id: "u-alice", username: "alice" } }) as unknown as Message;
    rerender(<MessageList {...props({ messages: [...msgs(5, 6), mine] })} />);
    expect(scroller().scrollTop).toBe(1100);
  });

  it("jumps to the bottom again when another conversation opens", () => {
    const { rerender } = render(<MessageList {...props({ messages: msgs(5, 6) })} />);
    scroller().scrollTop = 50;
    rerender(<MessageList {...props({ conversationId: "c-2", messages: msgs(1, 3) })} />);
    expect(scroller().scrollTop).toBe(1000);
  });

  it("shows author, time, edited marker, and highlights tags", () => {
    const tagged = makeMessage(6, {
      text: "ping @carol now",
      mentions: [{ user_id: "u-carol", username: "carol" }],
      edited: true,
    }) as unknown as Message;
    render(<MessageList {...props({ messages: [makeMessage(5) as unknown as Message, tagged] })} />);

    const article = screen.getAllByRole("article")[1];
    expect(within(article).getByText("bob")).toBeInTheDocument();
    expect(within(article).getByText(/edited/i)).toBeInTheDocument();
    expect(within(article).getByText("@carol")).toHaveClass("tag");
    expect(within(article).getByRole("time")).toHaveAttribute("datetime", tagged.created_at);
    expect(within(screen.getAllByRole("article")[0]).queryByText(/edited/i)).not.toBeInTheDocument();
  });

  it("renders message text as text, never as HTML", () => {
    const evil = makeMessage(6, { text: "<img src=x onerror=alert(1)>" }) as unknown as Message;
    render(<MessageList {...props({ messages: [evil] })} />);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("separates messages from different days", () => {
    const a = makeMessage(1, { created_at: "2026-12-09T15:00:00Z" }) as unknown as Message;
    const b = makeMessage(2, { created_at: "2026-12-10T15:00:00Z" }) as unknown as Message;
    render(<MessageList {...props({ messages: [a, b] })} />);
    const separators = screen.getAllByRole("separator");
    expect(separators).toHaveLength(2);
    expect(separators[0]).toHaveTextContent(/December 9/);
    expect(separators[1]).toHaveTextContent(/December 10/);
  });

  it("offers Edit only on the user's own messages", () => {
    const mine = makeMessage(6, { author: { id: "u-alice", username: "alice" } }) as unknown as Message;
    render(<MessageList {...props({ messages: [makeMessage(5) as unknown as Message, mine] })} />);
    expect(screen.getAllByRole("button", { name: /edit message/i })).toHaveLength(1);
  });

  it("edits a message inline and can cancel", async () => {
    const mine = makeMessage(6, { text: "typo", author: { id: "u-alice", username: "alice" } }) as unknown as Message;
    const p = props({ messages: [mine] });
    render(<MessageList {...p} />);

    await userEvent.click(screen.getByRole("button", { name: /edit message/i }));
    const box = screen.getByRole("textbox", { name: /edit message/i });
    expect(box).toHaveValue("typo");
    await userEvent.clear(box);
    await userEvent.type(box, "fixed");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(p.onEdit).toHaveBeenCalledWith("m-6", "fixed", []));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: /edit message/i })).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: /edit message/i }));
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.queryByRole("textbox", { name: /edit message/i })).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no messages", () => {
    render(<MessageList {...props({ messages: [], hasMore: false })} />);
    expect(screen.getByText(/no messages yet/i)).toBeInTheDocument();
  });
});
