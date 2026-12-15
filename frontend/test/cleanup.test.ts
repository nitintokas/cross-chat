import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");

/** The text of one top-level service block in compose.yml. */
function service(compose: string, name: string): string {
  const start = compose.indexOf(`\n  ${name}:\n`);
  if (start === -1) return "";
  const rest = compose.slice(start + 1);
  const end = rest.slice(1).search(/\n  [a-z0-9-]+:\n|\nvolumes:/);
  return end === -1 ? rest : rest.slice(0, end + 1);
}

describe("dev API reload", () => {
  it("restarts only for application code, not for tests", () => {
    expect(read("Dockerfile")).toMatch(/"--reload-dir",\s*"app"/);
  });
});

describe("isolated end-to-end stack", () => {
  const compose = read("compose.yml");

  it("runs its own API on its own database and Redis database, behind the e2e profile", () => {
    const api = service(compose, "api-e2e");
    expect(api).toContain('profiles: ["e2e"]');
    expect(api).toContain("MONGO_DB: cross_e2e");
    expect(api).toContain("redis://redis:6379/1");
    expect(api).toContain("8001:8000");
    expect(api).toContain("ALLOWED_ORIGINS: http://localhost:3001");
    expect(api).not.toContain("cross_chat");
    expect(api).toContain("healthcheck");
  });

  it("runs its own web server that talks only to the e2e API", () => {
    const web = service(compose, "web-e2e");
    expect(web).toContain('profiles: ["e2e"]');
    expect(web).toContain("3001:3000");
    expect(web).toContain("API_URL: http://api-e2e:8000");
    expect(web).toContain("NEXT_PUBLIC_WS_URL: ws://localhost:8001/api/ws");
    expect(web).toContain("NEXT_DIST_DIR: .next-e2e");
    expect(web).toContain("healthcheck");
    expect(web).not.toContain("http://api:8000");
  });

  it("keeps the development services free of the e2e settings", () => {
    expect(service(compose, "api")).toContain("MONGO_DB: cross_chat");
    expect(service(compose, "web")).toContain("API_URL: http://api:8000");
    expect(service(compose, "web")).not.toContain("NEXT_DIST_DIR");
  });

  it("points Playwright at the e2e web server and wipes the e2e data first", () => {
    const config = read("frontend", "playwright.config.ts");
    expect(config).toContain("http://localhost:3001");
    expect(config).not.toContain("http://localhost:3000");
    expect(config).toContain("globalSetup");
  });

  it("empties only the e2e database and Redis database 1 before a run", () => {
    const setup = read("frontend", "e2e", "global-setup.ts");
    expect(setup).toContain("cross_e2e");
    expect(setup).toContain('"-n", "1"');
    expect(setup).not.toContain("cross_chat");
  });

  it("starts the e2e stack before the tests run", () => {
    const pkg = JSON.parse(read("frontend", "package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["test:e2e"]).toContain("--profile e2e up -d --wait api-e2e web-e2e");
    expect(pkg.scripts["test:e2e"]).toContain("playwright test");
  });

  it("lets the web build folder be chosen, and keeps the e2e folder out of git, Docker, and the type check", () => {
    expect(read("frontend", "next.config.ts")).toContain("NEXT_DIST_DIR");
    expect(read("frontend", ".gitignore")).toContain(".next-e2e");
    expect(read("frontend", ".dockerignore")).toContain(".next-e2e");
    expect(read("frontend", "tsconfig.json")).toContain(".next-e2e");
    expect(read("frontend", "vitest.config.ts")).toContain(".next-e2e");
  });
});

describe("leftovers", () => {
  it("has no unused local virtual environment", () => {
    expect(existsSync(path.join(ROOT, ".venv"))).toBe(false);
  });

  it("ignores the generated TypeScript build cache (the type check recreates it)", () => {
    expect(read("frontend", ".gitignore")).toContain("tsconfig.tsbuildinfo");
  });

  it("has no unused app_env setting", () => {
    expect(read("app", "config.py")).not.toMatch(/app_env/i);
    expect(read("compose.yml")).not.toMatch(/APP_ENV/);
  });
});
