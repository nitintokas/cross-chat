import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubFetch } from "@/test/fakes";
import { StartDmDialog } from "./StartDmDialog";

afterEach(() => vi.unstubAllGlobals());

describe("StartDmDialog", () => {
  it("finds people by username prefix", async () => {
    stubFetch({ "GET /api/users?q=al": [{ id: "u-alan", username: "alan" }] });
    render(<StartDmDialog onStarted={vi.fn()} onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/find a person/i), "al");
    expect(await screen.findByRole("button", { name: /alan/i })).toBeInTheDocument();
  });

  it("starts the conversation with the chosen person", async () => {
    const fetchMock = stubFetch({
      "GET /api/users?q=al": [{ id: "u-alan", username: "alan" }],
      "POST /api/dms": { id: "d-9", other_user: { id: "u-alan", username: "alan" } },
    });
    const onStarted = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<StartDmDialog onStarted={onStarted} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText(/find a person/i), "al");
    await userEvent.click(await screen.findByRole("button", { name: /alan/i }));

    expect(onStarted).toHaveBeenCalledWith({ id: "d-9", other_user: { id: "u-alan", username: "alan" } });
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ user_id: "u-alan" });
    expect(onClose).toHaveBeenCalled();
  });

  it("says when no one matches", async () => {
    stubFetch({ "GET /api/users?q=zz": [] });
    render(<StartDmDialog onStarted={vi.fn()} onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/find a person/i), "zz");
    expect(await screen.findByText(/no one found/i)).toBeInTheDocument();
  });

  it("shows an error when the conversation cannot be started", async () => {
    stubFetch({
      "GET /api/users?q=al": [{ id: "u-alan", username: "alan" }],
      "POST /api/dms": { __status: 404, detail: "User not found" },
    });
    const onClose = vi.fn();
    render(<StartDmDialog onStarted={vi.fn()} onClose={onClose} />);
    await userEvent.type(screen.getByLabelText(/find a person/i), "al");
    await userEvent.click(await screen.findByRole("button", { name: /alan/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("User not found");
    expect(onClose).not.toHaveBeenCalled();
  });
});
