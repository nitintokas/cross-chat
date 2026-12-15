import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeMessage, stubFetch } from "@/test/fakes";
import { SearchPanel } from "./SearchPanel";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push, refresh: vi.fn() }) }));

beforeEach(() => push.mockClear());
afterEach(() => vi.unstubAllGlobals());

const channelHit = {
  message: makeMessage(4, { text: "the deploy finished" }),
  conversation: { id: "c-1", type: "channel", name: "general", other_user: null },
};
const dmHit = {
  message: makeMessage(2, { text: "private deploy note" }),
  conversation: { id: "d-1", type: "dm", name: null, other_user: { id: "u-bob", username: "bob" } },
};

describe("SearchPanel", () => {
  it("explains what to do before anything is typed", () => {
    render(<SearchPanel onClose={vi.fn()} />);
    expect(screen.getByRole("textbox", { name: /search messages/i })).toHaveFocus();
    expect(screen.getByText(/search the channels you have joined/i)).toBeInTheDocument();
  });

  it("searches after typing and shows channel and direct message results", async () => {
    const fetchMock = stubFetch({ "GET /api/search?q=deploy&limit=20": { items: [channelHit, dmHit], has_more: false } });
    render(<SearchPanel onClose={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox", { name: /search messages/i }), "deploy");

    expect(await screen.findByText("the deploy finished")).toBeInTheDocument();
    expect(screen.getByText("#general")).toBeInTheDocument();
    expect(screen.getByText("Direct message with bob")).toBeInTheDocument();
    expect(screen.getAllByText("bob").length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(1); // typing is debounced into one request
  });

  it("opens the conversation of a result and closes", async () => {
    stubFetch({ "GET /api/search?q=deploy&limit=20": { items: [channelHit], has_more: false } });
    const onClose = vi.fn();
    render(<SearchPanel onClose={onClose} />);
    await userEvent.type(screen.getByRole("textbox", { name: /search messages/i }), "deploy");

    await userEvent.click(await screen.findByRole("button", { name: /the deploy finished/i }));

    expect(push).toHaveBeenCalledWith("/chat/c-1");
    expect(onClose).toHaveBeenCalled();
  });

  it("shows an empty state when nothing matches", async () => {
    stubFetch({ "GET /api/search?q=zzz&limit=20": { items: [], has_more: false } });
    render(<SearchPanel onClose={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox", { name: /search messages/i }), "zzz");
    expect(await screen.findByText(/no messages match/i)).toBeInTheDocument();
  });

  it("does not search for blank text", async () => {
    const fetchMock = stubFetch({});
    render(<SearchPanel onClose={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox", { name: /search messages/i }), "   ");
    await new Promise((r) => setTimeout(r, 400));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads more results", async () => {
    stubFetch({
      "GET /api/search?q=deploy&limit=20": { items: [channelHit], has_more: true },
      "GET /api/search?q=deploy&limit=20&skip=1": { items: [dmHit], has_more: false },
    });
    render(<SearchPanel onClose={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox", { name: /search messages/i }), "deploy");
    await userEvent.click(await screen.findByRole("button", { name: /load more/i }));
    expect(await screen.findByText("private deploy note")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /load more/i })).not.toBeInTheDocument();
  });

  it("shows an error and closes with Escape", async () => {
    stubFetch({ "GET /api/search?q=x&limit=20": { __status: 500, detail: "Search is unavailable" } });
    const onClose = vi.fn();
    render(<SearchPanel onClose={onClose} />);
    await userEvent.type(screen.getByRole("textbox", { name: /search messages/i }), "x");
    expect(await screen.findByText("Search is unavailable")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
