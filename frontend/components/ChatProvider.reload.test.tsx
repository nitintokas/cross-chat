import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { alice, config, FakeWebSocket, stubFetch } from "@/test/fakes";
import { ChatProvider, useChat } from "./ChatProvider";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));

const general = { id: "c-1", name: "general", visibility: "public", is_member: true };
const random = { id: "c-2", name: "random", visibility: "public", is_member: false };
const randomJoined = { ...random, is_member: true };
const dm = { id: "d-1", other_user: { id: "u-bob", username: "bob" } };

function Probe() {
  const chat = useChat();
  return (
    <div>
      <p data-testid="joined">{chat.channels.joined.map((c) => c.name).join(",")}</p>
      <button onClick={() => void chat.refreshLists()}>reload now</button>
    </div>
  );
}

let channelData: { joined: unknown[]; others: unknown[] };
let dmData: unknown[];
let fetchMock: ReturnType<typeof stubFetch>;

function listCalls() {
  return fetchMock.mock.calls.filter(([url]) => url === "/api/channels").length;
}

async function setup() {
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  fetchMock = stubFetch({ "GET /api/channels": () => channelData, "GET /api/dms": () => dmData });
  render(
    <ChatProvider me={alice} config={config}>
      <Probe />
    </ChatProvider>,
  );
  await waitFor(() => expect(screen.getByTestId("joined")).toHaveTextContent("general"));
  act(() => FakeWebSocket.last.open());
  expect(listCalls()).toBe(1);
}

function send(event: unknown) {
  act(() => FakeWebSocket.last.receive(event));
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  channelData = { joined: [general], others: [random] };
  dmData = [dm];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("reloading the lists after a live event", () => {
  it("does nothing when the lists already show the change", async () => {
    await setup();
    send({ type: "membership.changed", conversation_id: "c-1", joined: true });
    send({ type: "dm.created", dm });
    send({ type: "membership.changed", conversation_id: "c-2", joined: false });
    await wait(500);
    expect(listCalls()).toBe(1);
  });

  it("reloads once when the change is not shown yet, for example from the user's other tab", async () => {
    await setup();
    channelData = { joined: [general, randomJoined], others: [] };
    send({ type: "membership.changed", conversation_id: "c-2", joined: true });
    await wait(500);
    await waitFor(() => expect(screen.getByTestId("joined")).toHaveTextContent("general,random"));
    expect(listCalls()).toBe(2);
  });

  it("reloads once for a direct message the lists do not show", async () => {
    await setup();
    dmData = [dm, { id: "d-2", other_user: { id: "u-cy", username: "cy" } }];
    send({ type: "dm.created", dm: dmData[1] });
    await wait(500);
    expect(listCalls()).toBe(2);
  });

  it("reloads once for a burst of events", async () => {
    await setup();
    channelData = { joined: [general, randomJoined], others: [] };
    send({ type: "membership.changed", conversation_id: "c-2", joined: true });
    send({ type: "membership.changed", conversation_id: "c-2", joined: true });
    send({ type: "membership.changed", conversation_id: "c-2", joined: true });
    await wait(500);
    expect(listCalls()).toBe(2);
  });

  it("makes one reload in total when the user's own action reloads first and the event follows", async () => {
    await setup();
    channelData = { joined: [general, randomJoined], others: [] };
    await userEvent.click(screen.getByText("reload now"));
    await waitFor(() => expect(screen.getByTestId("joined")).toHaveTextContent("general,random"));
    send({ type: "membership.changed", conversation_id: "c-2", joined: true });
    await wait(500);
    expect(listCalls()).toBe(2);
  });

  it("waits a moment before checking, so an own reload in flight can finish first", async () => {
    await setup();
    channelData = { joined: [general, randomJoined], others: [] };
    send({ type: "membership.changed", conversation_id: "c-2", joined: true });
    await wait(50);
    expect(listCalls()).toBe(1);
    await wait(300);
    expect(listCalls()).toBe(2);
  });

  it("still reloads straight away after the socket reconnects", async () => {
    await setup();
    act(() => FakeWebSocket.last.serverClose(1006));
    await wait(30_000);
    act(() => FakeWebSocket.last.open());
    await waitFor(() => expect(listCalls()).toBe(2));
  });
});
