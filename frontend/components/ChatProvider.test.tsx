import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { alice, config, FakeWebSocket, stubFetch } from "@/test/fakes";
import { ChatProvider, useChat } from "./ChatProvider";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push, refresh: vi.fn() }) }));

const general = { id: "c-1", name: "general", visibility: "public", is_member: true };
const random = { id: "c-2", name: "random", visibility: "public", is_member: false };
const dm = { id: "d-1", other_user: { id: "u-bob", username: "bob" } };

function Probe() {
  const chat = useChat();
  return (
    <div>
      <p data-testid="joined">{chat.channels.joined.map((c) => c.name).join(",")}</p>
      <p data-testid="others">{chat.channels.others.map((c) => c.name).join(",")}</p>
      <p data-testid="dms">{chat.dms.map((d) => d.other_user.username).join(",")}</p>
      <p data-testid="reconnects">{chat.reconnects}</p>
      <button onClick={() => chat.logout()}>logout</button>
    </div>
  );
}

function renderProvider() {
  return render(
    <ChatProvider me={alice} config={config}>
      <Probe />
    </ChatProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
});
afterEach(() => vi.unstubAllGlobals());

describe("ChatProvider", () => {
  it("loads channels and direct messages", async () => {
    stubFetch({
      "GET /api/channels": { joined: [general], others: [random] },
      "GET /api/dms": [dm],
    });
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("joined")).toHaveTextContent("general"));
    expect(screen.getByTestId("others")).toHaveTextContent("random");
    expect(screen.getByTestId("dms")).toHaveTextContent("bob");
  });

  it("reloads the lists when membership changes or a DM starts", async () => {
    let channels: { joined: unknown[]; others: unknown[] } = { joined: [general], others: [random] };
    stubFetch({ "GET /api/channels": () => channels, "GET /api/dms": [] });
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("joined")).toHaveTextContent("general"));

    channels = { joined: [general, { ...random, is_member: true }], others: [] };
    act(() => FakeWebSocket.last.open());
    act(() => FakeWebSocket.last.receive({ type: "membership.changed", conversation_id: "c-2", joined: true }));
    await waitFor(() => expect(screen.getByTestId("joined")).toHaveTextContent("general,random"));
  });

  it("logs out through the API and returns to the login page", async () => {
    const fetchMock = stubFetch({
      "GET /api/channels": { joined: [], others: [] },
      "GET /api/dms": [],
      "POST /api/auth/logout": null,
    });
    renderProvider();
    await userEvent.click(screen.getByRole("button", { name: "logout" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
    expect(fetchMock.mock.calls.some(([url, init]) => url === "/api/auth/logout" && init?.method === "POST")).toBe(true);
  });

  it("still returns to login when the logout call fails", async () => {
    stubFetch({
      "GET /api/channels": { joined: [], others: [] },
      "GET /api/dms": [],
      "POST /api/auth/logout": { __status: 401, detail: "Not authenticated" },
    });
    renderProvider();
    await userEvent.click(screen.getByRole("button", { name: "logout" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });

  it("goes to login when the socket reports the session ended", async () => {
    stubFetch({ "GET /api/channels": { joined: [], others: [] }, "GET /api/dms": [] });
    renderProvider();
    act(() => FakeWebSocket.last.open());
    act(() => FakeWebSocket.last.serverClose(4401));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
  });

  it("counts reconnects so open conversations can refetch", async () => {
    stubFetch({ "GET /api/channels": { joined: [], others: [] }, "GET /api/dms": [] });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderProvider();
    act(() => FakeWebSocket.last.open());
    expect(screen.getByTestId("reconnects")).toHaveTextContent("0");
    act(() => FakeWebSocket.last.serverClose(1006));
    act(() => vi.advanceTimersByTime(1000));
    act(() => FakeWebSocket.last.open());
    expect(screen.getByTestId("reconnects")).toHaveTextContent("1");
    vi.useRealTimers();
  });
});
