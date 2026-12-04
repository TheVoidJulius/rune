import { start } from "./start.js";

start().catch((err) => {
  console.error("The server couldn't start:", err.message);
  process.exit(1);
});
