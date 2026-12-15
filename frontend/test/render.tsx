import { render } from "@testing-library/react";
import { ReactElement } from "react";
import { ChatProvider } from "@/components/ChatProvider";
import { alice, config, FakeWebSocket, stubFetch } from "./fakes";

export const general = { id: "c-1", name: "general", visibility: "public", is_member: true };
export const random = { id: "c-2", name: "random", visibility: "public", is_member: false };
export const bobDm = { id: "d-1", other_user: { id: "u-bob", username: "bob" } };

type Options = {
  joined?: unknown[];
  others?: unknown[];
  dms?: unknown[];
  routes?: Record<string, unknown>;
};

/** Renders inside a real ChatProvider with a stubbed network and WebSocket. */
export function renderWithChat(ui: ReactElement, { joined = [general], others = [random], dms = [bobDm], routes = {} }: Options = {}) {
  FakeWebSocket.reset();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  const fetchMock = stubFetch({
    "GET /api/channels": { joined, others },
    "GET /api/dms": dms,
    ...routes,
  });
  const view = render(
    <ChatProvider me={alice} config={config}>
      {ui}
    </ChatProvider>,
  );
  return { fetchMock, ...view };
}
