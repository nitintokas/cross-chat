import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeMessage } from "@/test/fakes";
import { bobDm, general, random, renderWithChat } from "@/test/render";
import { ConversationView } from "./ConversationView";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

afterEach(() => vi.unstubAllGlobals());

const history = { items: [makeMessage(2, { text: "second" }), makeMessage(1, { text: "first" })], as_of: 2, has_more: false };

describe("ConversationView", () => {
  it("shows a channel the user belongs to with its messages, composer, and a leave action", async () => {
    renderWithChat(<ConversationView id="c-1" />, {
      routes: { "GET /api/conversations/c-1/messages?limit=30": history },
    });

    expect(await screen.findByRole("heading", { name: "general" })).toBeInTheDocument();
    expect(await screen.findByText("first")).toBeInTheDocument();
    const texts = screen.getAllByRole("article").map((a) => within(a).getByText(/first|second/).textContent);
    expect(texts).toEqual(["first", "second"]);
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveAttribute("placeholder", "Message #general");
    expect(screen.getByRole("button", { name: "Leave channel" })).toBeInTheDocument();
  });

  it("sends a message and shows it", async () => {
    const sent = makeMessage(3, { text: "hello team", author: { id: "u-alice", username: "alice" } });
    const { fetchMock } = renderWithChat(<ConversationView id="c-1" />, {
      routes: {
        "GET /api/conversations/c-1/messages?limit=30": history,
        "POST /api/conversations/c-1/messages": sent,
      },
    });
    await screen.findByText("first");

    await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "hello team");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    expect(await screen.findByText("hello team")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ text: "hello team", mentions: [] });
  });

  it("shows only the name and a Join action for a channel the user has not joined", async () => {
    const { fetchMock } = renderWithChat(<ConversationView id="c-2" />);

    expect(await screen.findByRole("heading", { name: "random" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join channel" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/messages"))).toBe(false);
  });

  it("joins, then shows the conversation", async () => {
    let joined = false;
    renderWithChat(<ConversationView id="c-2" />, {
      routes: {
        "GET /api/channels": () => (joined ? { joined: [general, { ...random, is_member: true }], others: [] } : { joined: [general], others: [random] }),
        "POST /api/channels/c-2/join": () => {
          joined = true;
          return null;
        },
        "GET /api/conversations/c-2/messages?limit=30": { items: [], as_of: 0, has_more: false },
      },
    });

    await userEvent.click(await screen.findByRole("button", { name: "Join channel" }));

    expect(await screen.findByRole("textbox", { name: "Message" })).toBeInTheDocument();
    expect(screen.getByText(/no messages yet/i)).toBeInTheDocument();
  });

  it("asks for confirmation before leaving, then returns to the join view", async () => {
    let left = false;
    const { fetchMock } = renderWithChat(<ConversationView id="c-1" />, {
      routes: {
        "GET /api/channels": () => (left ? { joined: [], others: [{ ...general, is_member: false }, random] } : { joined: [general], others: [random] }),
        "GET /api/conversations/c-1/messages?limit=30": history,
        "POST /api/channels/c-1/leave": () => {
          left = true;
          return null;
        },
      },
    });
    await screen.findByText("first");

    await userEvent.click(screen.getByRole("button", { name: "Leave channel" }));
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/leave"))).toBe(false);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));

    expect(await screen.findByRole("button", { name: "Join channel" })).toBeInTheDocument();
    expect(screen.queryByText("first")).not.toBeInTheDocument();
  });

  it("can cancel leaving", async () => {
    const { fetchMock } = renderWithChat(<ConversationView id="c-1" />, {
      routes: { "GET /api/conversations/c-1/messages?limit=30": history },
    });
    await screen.findByText("first");
    await userEvent.click(screen.getByRole("button", { name: "Leave channel" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/leave"))).toBe(false);
  });

  it("shows a direct message with no leave action and no tag suggestions", async () => {
    const { fetchMock } = renderWithChat(<ConversationView id="d-1" />, {
      routes: { "GET /api/conversations/d-1/messages?limit=30": { items: [], as_of: 0, has_more: false } },
    });

    expect(await screen.findByRole("heading", { name: "bob" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /leave/i })).not.toBeInTheDocument();
    const box = await screen.findByRole("textbox", { name: "Message" });
    expect(box).toHaveAttribute("placeholder", "Message bob");

    await userEvent.type(box, "hi @bo");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/members"))).toBe(false);
    expect(bobDm.id).toBe("d-1");
  });

  it("says when the conversation does not exist", async () => {
    renderWithChat(<ConversationView id="nope" />);
    expect(await screen.findByText(/conversation not found/i)).toBeInTheDocument();
  });

  it("shows an error with a retry when messages fail to load", async () => {
    renderWithChat(<ConversationView id="c-1" />, {
      routes: { "GET /api/conversations/c-1/messages?limit=30": { __status: 500, detail: "Server error" } },
    });
    expect(await screen.findByText("Server error")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/loading messages/i)).not.toBeInTheDocument());
  });
});
