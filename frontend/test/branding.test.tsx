import { render, screen } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { LoginForm, SignupForm } from "@/components/AuthForms";
import { ChatShell } from "@/components/ChatShell";
import { Sidebar } from "@/components/Sidebar";
import { renderWithChat } from "@/test/render";
import { metadata as rootMetadata } from "@/app/layout";
import { metadata as loginMetadata } from "@/app/(auth)/login/page";
import { metadata as signupMetadata } from "@/app/(auth)/signup/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/chat",
}));

afterEach(() => vi.unstubAllGlobals());

// Built at run time so this file does not contain the old name itself.
const OLD_WORD = ["bl", "ink"].join("");
const OLD_NAME = `${OLD_WORD[0].toUpperCase()}${OLD_WORD.slice(1)} Chat`;

describe("product name", () => {
  it("shows Cross Chat in the sidebar", () => {
    render(
      <Sidebar
        me={{ id: "u-1", username: "alice" }}
        channels={{ joined: [], others: [] }}
        dms={[]}
        activeId={undefined}
        onNewChannel={vi.fn()}
        onNewDm={vi.fn()}
        onOpenSearch={vi.fn()}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.getByText("Cross Chat")).toBeInTheDocument();
    expect(screen.queryByText(OLD_NAME)).not.toBeInTheDocument();
  });

  it("shows Cross Chat in the mobile top bar", async () => {
    renderWithChat(<ChatShell>x</ChatShell>);
    expect((await screen.findAllByText("Cross Chat")).length).toBeGreaterThan(0);
    expect(screen.queryByText(OLD_NAME)).not.toBeInTheDocument();
  });

  it("shows Cross Chat on the login and signup pages", () => {
    for (const form of [<LoginForm key="login" />, <SignupForm key="signup" />]) {
      const { container, unmount } = render(form);
      expect(screen.getAllByText("Cross Chat").length).toBeGreaterThan(0);
      expect(container.textContent).not.toContain(OLD_NAME);
      unmount();
    }
  });

  it("uses Cross Chat in the page titles", () => {
    expect(rootMetadata.title).toBe("Cross Chat");
    expect(loginMetadata.title).toBe("Log in | Cross Chat");
    expect(signupMetadata.title).toBe("Sign up | Cross Chat");
  });
});

const ROOT = path.resolve(__dirname, "../..");
const SKIP_DIRS = new Set(["node_modules", ".next", ".next-e2e", ".git", "test-results", "playwright-report", "__pycache__", ".pytest_cache", ".venv", "venv", "screenshots"]);
const SKIP_PATHS = [path.join(ROOT, ".cursor", "context.md"), path.join(ROOT, "docs", "specs", "rename-cross-chat")];
const TEXT_EXT = new Set([".py", ".ts", ".tsx", ".mjs", ".js", ".json", ".md", ".mdc", ".yml", ".yaml", ".txt", ".ini", ".css", ".toml", ".env", ""]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (SKIP_DIRS.has(name) || SKIP_PATHS.some((p) => full === p)) continue;
    if (statSync(full).isDirectory()) walk(full, out);
    else if (TEXT_EXT.has(path.extname(name))) out.push(full);
  }
  return out;
}

describe("no leftover old name", () => {
  it("has no old product or database name in source, config, or docs", () => {
    const hits = walk(ROOT)
      .filter((file) => readFileSync(file, "utf8").toLowerCase().includes(OLD_WORD))
      .map((file) => path.relative(ROOT, file));
    expect(hits).toEqual([]);
  });
});
