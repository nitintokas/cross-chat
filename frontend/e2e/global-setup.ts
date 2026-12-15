import { execFileSync } from "node:child_process";
import path from "node:path";

const COMPOSE = ["compose", "-f", path.resolve(__dirname, "../../compose.yml")];

function compose(args: string[]) {
  try {
    return execFileSync("docker", [...COMPOSE, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not reset the end-to-end data. Is Docker running and the stack up (npm run test:e2e)?\n${detail}`,
    );
  }
}

/** Empties the end-to-end database (keeping its indexes) and its Redis database before every run. */
export default function globalSetup() {
  compose([
    "exec", "-T", "mongo", "mongosh", "--quiet", "cross_e2e",
    "--eval", "db.getCollectionNames().forEach((name) => db.getCollection(name).deleteMany({}))",
  ]);
  compose(["exec", "-T", "redis", "redis-cli", "-n", "1", "FLUSHDB"]);
}
