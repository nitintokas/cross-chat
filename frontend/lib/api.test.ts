import { ApiError, api } from "./api";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: "x",
    json: async () => body,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("api", () => {
  it("sends JSON to /api and returns the parsed body", async () => {
    const fn = mockFetch(200, { id: "1" });
    const result = await api<{ id: string }>("POST", "/auth/login", { username: "a" });
    expect(result).toEqual({ id: "1" });
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe("/api/auth/login");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe(JSON.stringify({ username: "a" }));
  });

  it("returns undefined for 204", async () => {
    mockFetch(204, null);
    expect(await api("POST", "/auth/logout")).toBeUndefined();
  });

  it("throws ApiError with the detail string", async () => {
    mockFetch(401, { detail: "Invalid username or password" });
    await expect(api("POST", "/auth/login", {})).rejects.toMatchObject({
      status: 401,
      message: "Invalid username or password",
    });
  });

  it("turns validation errors into readable text and per-field messages", async () => {
    mockFetch(422, {
      detail: [
        { loc: ["body", "email"], msg: "value is not a valid email address: no @", type: "value_error" },
        { loc: ["body", "password"], msg: "String should have at least 8 characters", type: "string_too_short" },
      ],
    });
    const error = (await api("POST", "/auth/signup", {}).catch((e) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
    expect(error.fieldErrors.email).toMatch(/valid email/);
    expect(error.fieldErrors.password).toMatch(/at least 8/);
    expect(error.message).toMatch(/email/);
  });

  it("reports a network failure as an ApiError with status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed")));
    await expect(api("GET", "/channels")).rejects.toMatchObject({ status: 0 });
  });
});
