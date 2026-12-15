import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FakeWebSocket } from "@/test/fakes";
import { general, renderWithChat } from "@/test/render";
import { ChatShell } from "./ChatShell";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: push, refresh: vi.fn() }),
  usePathname: () => "/chat/c-1",
}));

beforeEach(() => push.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("ChatShell", () => {
  it("shows the sidebar with the user's lists and the page content", async () => {
    renderWithChat(
      <ChatShell>
        <p>page body</p>
      </ChatShell>,
    );
    expect(await screen.findByRole("link", { name: "general" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "random" })).toBeInTheDocument();
    expect(screen.getByText("page body")).toBeInTheDocument();
  });

  it("creates a channel and opens it", async () => {
    const created = { id: "c-9", name: "design", visibility: "public", is_member: true };
    const { fetchMock } = renderWithChat(<ChatShell>x</ChatShell>, { routes: { "POST /api/channels": created } });
    await userEvent.click(await screen.findByRole("button", { name: /create channel/i }));
    await userEvent.type(screen.getByLabelText(/channel name/i), "design");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^create$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/chat/c-9"));
    const post = fetchMock.mock.calls.find(([url, init]) => url === "/api/channels" && init?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ name: "design" });
  });

  it("reloads the lists once after creating a channel, even when the server's live event follows", async () => {
    const created = { id: "c-9", name: "design", visibility: "public", is_member: true };
    let joined: unknown[] = [general];
    const { fetchMock } = renderWithChat(<ChatShell>x</ChatShell>, {
      routes: { "GET /api/channels": () => ({ joined, others: [] }), "POST /api/channels": () => ((joined = [general, created]), created) },
    });
    const listCalls = () => fetchMock.mock.calls.filter(([url, init]) => url === "/api/channels" && init?.method === "GET").length;
    await userEvent.click(await screen.findByRole("button", { name: /create channel/i }));
    await userEvent.type(screen.getByLabelText(/channel name/i), "design");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^create$/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/chat/c-9"));

    act(() => FakeWebSocket.last.receive({ type: "membership.changed", conversation_id: "c-9", joined: true }));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(listCalls()).toBe(2);
  });

  it("starts a direct message and opens it", async () => {
    renderWithChat(<ChatShell>x</ChatShell>, {
      routes: {
        "GET /api/users?q=al": [{ id: "u-alan", username: "alan" }],
        "POST /api/dms": { id: "d-9", other_user: { id: "u-alan", username: "alan" } },
      },
    });
    await userEvent.click(await screen.findByRole("button", { name: /new direct message/i }));
    await userEvent.type(screen.getByLabelText(/find a person/i), "al");
    await userEvent.click(await screen.findByRole("button", { name: /alan/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/chat/d-9"));
  });

  it("opens search and logs out", async () => {
    renderWithChat(<ChatShell>x</ChatShell>, { routes: { "POST /api/auth/logout": null } });
    await userEvent.click(await screen.findByRole("button", { name: "Search messages" }));
    expect(screen.getByRole("dialog", { name: /search/i })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: /log out/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });

  it("opens the conversation list from the mobile bar", async () => {
    renderWithChat(<ChatShell>x</ChatShell>);
    const nav = (await screen.findByRole("navigation", { name: "Conversations" })).closest("aside")!;
    expect(nav).toHaveAttribute("data-open", "false");
    await userEvent.click(screen.getByRole("button", { name: /open conversations/i }));
    expect(nav).toHaveAttribute("data-open", "true");
    expect(general.name).toBe("general");
  });
});
