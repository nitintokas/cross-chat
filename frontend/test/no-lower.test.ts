import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");

describe("no lowercase copies in the rules and plan", () => {
  it("the backend rule file does not tell future work to store lowercase copies", () => {
    expect(read(".cursor", "rules", "fastapi-pydantic.mdc")).not.toContain("_lower");
  });

  it("the chat-app plan describes users and channels without lowercase copies", () => {
    expect(read("docs", "specs", "chat-app", "plan.md")).not.toContain("_lower");
  });
});
