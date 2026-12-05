import { createServer } from "node:http";
import app from "./app";
import { logger } from "./lib/logger";
import { attachMultiplayer } from "./lib/multiplayer";

// Replit's API artifact is configured for local port 8080. Keep that as a
// fallback in development if the artifact runner does not inject PORT.
const rawPort = process.env["PORT"]?.trim() || "8080";
const port = Number(rawPort);

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = createServer(app);
attachMultiplayer(server);

server.once("error", (err) => {
  logger.error({ err, port }, "Error listening on API port");
  process.exit(1);
});

server.listen(port, "0.0.0.0", () => {
  logger.info({ port, host: "0.0.0.0" }, "API server listening");
});
