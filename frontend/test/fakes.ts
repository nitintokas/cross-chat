// Test doubles shared by component tests.

export class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static reset() {
    FakeWebSocket.instances = [];
  }
  static get last() {
    return FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  }

  url: string;
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.();
  }
  receive(event: unknown) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
  serverClose(code: number) {
    this.onclose?.({ code });
  }
}

type Routes = Record<string, unknown | ((init?: RequestInit) => unknown)>;

/** Replaces fetch. Keys are "METHOD /api/path"; values are a body or a function returning one. */
export function stubFetch(routes: Routes, status = 200) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    if (!(key in routes)) return { ok: false, status: 404, statusText: "Not Found", json: async () => ({ detail: `no stub for ${key}` }) };
    const value = routes[key];
    const body = typeof value === "function" ? (value as (i?: RequestInit) => unknown)(init) : value;
    if (body === null) return { ok: true, status: 204, statusText: "", json: async () => null };
    if (body && typeof body === "object" && "__status" in (body as object)) {
      const { __status, ...rest } = body as { __status: number };
      return { ok: __status < 300, status: __status, statusText: "", json: async () => rest };
    }
    return { ok: status < 300, status, statusText: "", json: async () => body };
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

export const alice = { id: "u-alice", username: "alice", email: "alice@example.com" };
export const config = { message_max_length: 4000, page_size_default: 30, page_size_max: 100 };

export function makeMessage(seq: number, overrides: Record<string, unknown> = {}) {
  return {
    id: `m-${seq}`,
    conversation_id: "c-1",
    seq,
    author: { id: "u-bob", username: "bob" },
    text: `message ${seq}`,
    mentions: [],
    created_at: `2026-12-10T15:${String(seq % 60).padStart(2, "0")}:00Z`,
    updated_at: `2026-12-10T15:${String(seq % 60).padStart(2, "0")}:00Z`,
    edited: false,
    ...overrides,
  };
}
