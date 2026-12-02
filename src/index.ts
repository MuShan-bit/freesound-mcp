#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.js";
import { VERSION } from "./version.js";

function main(): void {
  const handle = serveStdio(() => createServer(), {
    onerror: (error) => {
      console.error("Freesound MCP server error:", error);
    },
  });
  console.error(`Freesound MCP server ${VERSION} running on stdio`);

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.error(`Received ${signal}, shutting down...`);
    try {
      await handle.close();
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

try {
  main();
} catch (error: unknown) {
  console.error("Fatal error in main():", error);
  process.exit(1);
}
