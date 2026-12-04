// npm run dev:local: the whole API with no setup. Downloads MongoDB the first
// time, keeps its data in server/.data, and adds demo accounts and events.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server-core";

process.env.NODE_ENV = "development";
process.env.JWT_SECRET ||= "local-development-only-secret-do-not-deploy";

const { start } = await import("../src/start.js");
const { seed } = await import("./seedData.js");

const dbPath = fileURLToPath(new URL("../.data", import.meta.url));
mkdirSync(dbPath, { recursive: true });
const mongo = await MongoMemoryServer.create({ instance: { dbPath, port: 27018, storageEngine: "wiredTiger" } });
await start({ mongoUri: mongo.getUri("zen") });
await seed("zen-demo-123");
console.log("Log in as admin@zen.test or organizer@zen.test with the password zen-demo-123");

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await mongo.stop({ doCleanup: false });
    process.exit(0);
  });
}
