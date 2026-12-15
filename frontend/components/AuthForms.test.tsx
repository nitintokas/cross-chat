import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginForm, SignupForm } from "./AuthForms";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: push, refresh: vi.fn() }) }));

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: status < 300, status, statusText: "", json: async () => body });
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => push.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("LoginForm", () => {
  it("posts credentials and goes to the chat on success", async () => {
    const fn = mockFetch(200, { id: "1", username: "alice" });
    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: /log in/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/chat"));
    expect(fn.mock.calls[0][0]).toBe("/api/auth/login");
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ username: "alice", password: "correct-horse-battery" });
  });

  it("shows the generic error from the server and stays on the page", async () => {
    mockFetch(401, { detail: "Invalid username or password" });
    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/username/i), "alice");
    await userEvent.type(screen.getByLabelText(/password/i), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: /log in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid username or password");
    expect(push).not.toHaveBeenCalled();
  });

  it("does not submit empty fields", async () => {
    const fn = mockFetch(200, {});
    render(<LoginForm />);
    await userEvent.click(screen.getByRole("button", { name: /log in/i }));
    expect(fn).not.toHaveBeenCalled();
    expect(await screen.findByText(/enter your username/i)).toBeInTheDocument();
  });

  it("links to signup", () => {
    render(<LoginForm />);
    expect(screen.getByRole("link", { name: /sign up/i })).toHaveAttribute("href", "/signup");
  });
});

describe("SignupForm", () => {
  async function fill(username: string, email: string, password: string) {
    await userEvent.type(screen.getByLabelText(/username/i), username);
    await userEvent.type(screen.getByLabelText(/email/i), email);
    await userEvent.type(screen.getByLabelText(/password/i), password);
    await userEvent.click(screen.getByRole("button", { name: /create account/i }));
  }

  it("creates the account and goes to the chat", async () => {
    const fn = mockFetch(201, { id: "1", username: "alice" });
    render(<SignupForm />);
    await fill("alice", "alice@example.com", "correct-horse-battery");

    await waitFor(() => expect(push).toHaveBeenCalledWith("/chat"));
    expect(fn.mock.calls[0][0]).toBe("/api/auth/signup");
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({
      username: "alice",
      email: "alice@example.com",
      password: "correct-horse-battery",
    });
  });

  it("checks the rules before calling the server", async () => {
    const fn = mockFetch(201, {});
    render(<SignupForm />);
    await fill("a!", "not-an-email", "short");

    expect(fn).not.toHaveBeenCalled();
    expect(await screen.findByText(/3 to 32 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/valid email/i)).toBeInTheDocument();
    expect(screen.getByText(/8 to 128 characters/i)).toBeInTheDocument();
  });

  it("shows a taken username under the username field", async () => {
    mockFetch(409, { detail: "Username is already taken" });
    render(<SignupForm />);
    await fill("alice", "alice@example.com", "correct-horse-battery");

    expect(await screen.findByText("Username is already taken")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a taken email under the email field", async () => {
    mockFetch(409, { detail: "Email is already registered" });
    render(<SignupForm />);
    await fill("alice", "alice@example.com", "correct-horse-battery");
    expect(await screen.findByText("Email is already registered")).toBeInTheDocument();
  });
});
