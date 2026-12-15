import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { stubFetch } from "@/test/fakes";
import { Composer } from "./Composer";

function setup(props: Partial<React.ComponentProps<typeof Composer>> = {}) {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(<Composer maxLength={20} onSubmit={onSubmit} placeholder="Message #general" channelId="c-1" {...props} />);
  return { onSubmit, box: screen.getByRole("textbox", { name: /message/i }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("Composer", () => {
  it("sends with the button and clears the box", async () => {
    const { onSubmit, box } = setup();
    await userEvent.type(box, "hello");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));
    expect(onSubmit).toHaveBeenCalledWith("hello", []);
    await waitFor(() => expect(box).toHaveValue(""));
  });

  it("sends with Enter and keeps a new line for Shift+Enter", async () => {
    const { onSubmit, box } = setup();
    await userEvent.type(box, "line one{Shift>}{Enter}{/Shift}two");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(box).toHaveValue("line one\ntwo");
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledWith("line one\ntwo", []);
  });

  it("does not send empty or whitespace-only text", async () => {
    const { onSubmit, box } = setup();
    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
    await userEvent.type(box, "   ");
    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("blocks text over the limit and shows the counter", async () => {
    const { onSubmit, box } = setup({ maxLength: 10 });
    await userEvent.type(box, "12345678901");
    expect(screen.getByText(/-1/)).toBeInTheDocument();
    expect(screen.getByText(/too long/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(box).toHaveValue("12345678901");
  });

  it("keeps the typed text and shows the error when sending fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(403, "You must join this channel first"));
    const { box } = setup({ onSubmit });
    await userEvent.type(box, "keep me");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You must join this channel first");
    expect(box).toHaveValue("keep me");
  });

  it("suggests channel members after @ and inserts the chosen tag", async () => {
    stubFetch({ "GET /api/channels/c-1/members?q=bo": [{ id: "u-bob", username: "bob" }] });
    const { onSubmit, box } = setup({ maxLength: 100 });
    await userEvent.type(box, "hi @bo");

    await userEvent.click(await screen.findByRole("option", { name: /bob/i }));
    expect(box).toHaveValue("hi @bob ");

    await userEvent.type(box, "ok");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));
    expect(onSubmit).toHaveBeenCalledWith("hi @bob ok", [{ user_id: "u-bob", username: "bob" }]);
  });

  it("selects a suggestion with the keyboard", async () => {
    stubFetch({ "GET /api/channels/c-1/members?q=": [{ id: "u-bob", username: "bob" }, { id: "u-cy", username: "cy" }] });
    const { box } = setup({ maxLength: 100 });
    await userEvent.type(box, "@");
    await screen.findByRole("option", { name: /bob/i });
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(box).toHaveValue("@cy ");
  });

  it("drops a tag when its text is deleted before sending", async () => {
    stubFetch({ "GET /api/channels/c-1/members?q=bo": [{ id: "u-bob", username: "bob" }] });
    const { onSubmit, box } = setup({ maxLength: 100 });
    await userEvent.type(box, "@bo");
    await userEvent.click(await screen.findByRole("option", { name: /bob/i }));
    await userEvent.clear(box);
    await userEvent.type(box, "never mind");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));
    expect(onSubmit).toHaveBeenCalledWith("never mind", []);
  });

  it("offers no suggestions in direct messages", async () => {
    const fetchMock = stubFetch({});
    const { box } = setup({ channelId: undefined, maxLength: 100 });
    await userEvent.type(box, "hi @bo");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts with initial text and tags, and can be cancelled (editing)", async () => {
    const onCancel = vi.fn();
    const { onSubmit, box } = setup({
      initialText: "hey @bob",
      initialMentions: [{ user_id: "u-bob", username: "bob" }],
      submitLabel: "Save",
      onCancel,
      maxLength: 100,
    });
    expect(box).toHaveValue("hey @bob");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));
    expect(onSubmit).toHaveBeenCalledWith("hey @bob", [{ user_id: "u-bob", username: "bob" }]);
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalled();
  });

  describe("tag lookup", () => {
    function memberCalls(fetchMock: ReturnType<typeof stubFetch>) {
      return fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("/members?q="));
    }

    it("sends one lookup for a name typed in one go, not one per letter", async () => {
      const fetchMock = stubFetch({ "GET /api/channels/c-1/members?q=bobby": [{ id: "u-b", username: "bobby" }] });
      const { box } = setup({ maxLength: 100 });
      await userEvent.type(box, "hi @bobby");
      expect(await screen.findByRole("option", { name: /@bobby/ })).toBeInTheDocument();
      expect(memberCalls(fetchMock)).toEqual(["/api/channels/c-1/members?q=bobby"]);
    });

    it("sends nothing while the user is not typing a tag", async () => {
      const fetchMock = stubFetch({});
      const { box } = setup({ maxLength: 100 });
      await userEvent.type(box, "just words");
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(memberCalls(fetchMock)).toEqual([]);
    });

    it("never lets a slow older answer replace the newer one", async () => {
      const gates: Record<string, () => void> = {};
      const answers: Record<string, unknown[]> = {
        "/api/channels/c-1/members?q=bo": [{ id: "u-bo", username: "bo_old" }],
        "/api/channels/c-1/members?q=bob": [{ id: "u-bob", username: "bob_new" }],
      };
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (url: string) =>
            new Promise((resolve) => {
              const respond = () => resolve({ ok: true, status: 200, statusText: "", json: async () => answers[url] ?? [] });
              if (url.endsWith("q=bo")) gates[url] = respond;
              else respond();
            }),
        ),
      );
      const { box } = setup({ maxLength: 100 });
      await userEvent.type(box, "@bo");
      await waitFor(() => expect(gates["/api/channels/c-1/members?q=bo"]).toBeDefined());
      await userEvent.type(box, "b");
      expect(await screen.findByRole("option", { name: /bob_new/ })).toBeInTheDocument();

      gates["/api/channels/c-1/members?q=bo"]();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole("option", { name: /bo_old/ })).not.toBeInTheDocument();
      expect(screen.getByRole("option", { name: /bob_new/ })).toBeInTheDocument();
    });
  });
});
