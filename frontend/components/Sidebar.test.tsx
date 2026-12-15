import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Sidebar } from "./Sidebar";

const general = { id: "c-1", name: "general", visibility: "public", is_member: true };
const design = { id: "c-3", name: "design", visibility: "public", is_member: true };
const random = { id: "c-2", name: "random", visibility: "public", is_member: false };
const dm = { id: "d-1", other_user: { id: "u-bob", username: "bob" } };

function setup(overrides = {}) {
  const props = {
    me: { id: "u-alice", username: "alice" },
    channels: { joined: [design, general], others: [random] },
    dms: [dm],
    activeId: undefined as string | undefined,
    onNewChannel: vi.fn(),
    onNewDm: vi.fn(),
    onOpenSearch: vi.fn(),
    onLogout: vi.fn(),
    ...overrides,
  };
  render(<Sidebar {...props} />);
  return props;
}

describe("Sidebar", () => {
  it("lists joined channels first, then channels the user has not joined", () => {
    setup();
    const joined = screen.getByRole("list", { name: /your channels/i });
    const others = screen.getByRole("list", { name: /other channels/i });
    expect(within(joined).getAllByRole("link").map((a) => a.textContent)).toEqual(["design", "general"]);
    expect(within(others).getAllByRole("link").map((a) => a.textContent)).toEqual(["random"]);

    const headings = screen.getAllByRole("heading").map((h) => h.textContent);
    expect(headings.indexOf("Channels")).toBeLessThan(headings.indexOf("Other channels"));
  });

  it("links every conversation to its chat page and marks the active one", () => {
    setup({ activeId: "c-1" });
    expect(screen.getByRole("link", { name: "general" })).toHaveAttribute("href", "/chat/c-1");
    expect(screen.getByRole("link", { name: "general" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "design" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "random" })).toHaveAttribute("href", "/chat/c-2");
    expect(screen.getByRole("link", { name: "bob" })).toHaveAttribute("href", "/chat/d-1");
  });

  it("shows empty states", () => {
    setup({ channels: { joined: [], others: [] }, dms: [] });
    expect(screen.getByText(/you have not joined any channels/i)).toBeInTheDocument();
    expect(screen.getByText(/no direct messages yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Other channels" })).not.toBeInTheDocument();
  });

  it("fires the create, direct message, search, and logout actions", async () => {
    const props = setup();
    await userEvent.click(screen.getByRole("button", { name: /create channel/i }));
    await userEvent.click(screen.getByRole("button", { name: /new direct message/i }));
    await userEvent.click(screen.getByRole("button", { name: /search messages/i }));
    await userEvent.click(screen.getByRole("button", { name: /log out/i }));
    expect(props.onNewChannel).toHaveBeenCalledTimes(1);
    expect(props.onNewDm).toHaveBeenCalledTimes(1);
    expect(props.onOpenSearch).toHaveBeenCalledTimes(1);
    expect(props.onLogout).toHaveBeenCalledTimes(1);
  });

  it("shows who is logged in", () => {
    setup();
    expect(screen.getByText("alice")).toBeInTheDocument();
  });

  it("highlights conversations with unread messages and shows the count", () => {
    setup({ unread: { "c-1": 3, "d-1": 120 } });
    const general = screen.getByRole("link", { name: /^general/ });
    expect(general).toHaveAttribute("data-unread", "true");
    expect(within(general).getByLabelText("3 unread messages")).toHaveTextContent("3");
    const bob = screen.getByRole("link", { name: /^bob/ });
    expect(bob).toHaveAttribute("data-unread", "true");
    expect(within(bob).getByLabelText("99+ unread messages")).toHaveTextContent("99+");
  });

  it("shows no highlight or count when nothing is unread", () => {
    setup({ unread: { "c-1": 0 } });
    expect(screen.getByRole("link", { name: "general" })).not.toHaveAttribute("data-unread");
    expect(screen.queryByLabelText(/unread messages?$/)).not.toBeInTheDocument();
  });

  it("uses the singular for one unread message", () => {
    setup({ unread: { "c-1": 1 } });
    expect(screen.getByLabelText("1 unread message")).toBeInTheDocument();
  });
});
