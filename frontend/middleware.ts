import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "./lib/constants";

// Quick gate only: a missing cookie means the visitor is not logged in. The chat layout still
// validates the session with the API, so a stale cookie is handled there.
export function middleware(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/chat/:path*"] };
