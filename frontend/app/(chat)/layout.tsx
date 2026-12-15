import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ChatProvider } from "@/components/ChatProvider";
import { ChatShell } from "@/components/ChatShell";
import { SESSION_COOKIE } from "@/lib/constants";
import type { AppConfig, UserMe } from "@/lib/types";

const API_URL = process.env.API_URL ?? "http://localhost:8000";

export default async function ChatLayout({ children }: { children: ReactNode }) {
  const sid = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!sid) redirect("/login");

  // The session is checked on the server on every page load, so a stale cookie goes to login.
  const meResponse = await fetch(`${API_URL}/api/auth/me`, { headers: { cookie: `${SESSION_COOKIE}=${sid}` }, cache: "no-store" });
  if (!meResponse.ok) redirect("/login");
  const configResponse = await fetch(`${API_URL}/api/config`, { cache: "no-store" });
  if (!configResponse.ok) throw new Error("Could not load the chat configuration");

  const me = (await meResponse.json()) as UserMe;
  const config = (await configResponse.json()) as AppConfig;

  return (
    <ChatProvider me={me} config={config}>
      <ChatShell>{children}</ChatShell>
    </ChatProvider>
  );
}
