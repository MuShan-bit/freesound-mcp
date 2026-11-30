import { chmodSync } from "node:fs";

// npm sets the executable bit for `bin` entries on install, but keeping the
// built entry point executable also makes `./build/index.js` work directly.
if (process.platform !== "win32") {
  chmodSync(new URL("../build/index.js", import.meta.url), 0o755);
}
