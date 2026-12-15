// @vitest-environment node
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

describe("middleware", () => {
  it("sends a visitor without a session cookie to /login", () => {
    const response = middleware(new NextRequest("http://localhost:3000/chat/abc"));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });

  it("lets a visitor with a session cookie through", () => {
    const request = new NextRequest("http://localhost:3000/chat", { headers: { cookie: "sid=abc" } });
    const response = middleware(request);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
