const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

test("startup preserves defaults and an unavailable saved shortcut", async (t) => {
  // This launches the actual Electron application, not a mocked config loader.
  // No provider or network is involved; the smoke harness uses an isolated profile.
  const run = (preferences, occupied) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-restart-test-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    if (preferences)
      fs.writeFileSync(
        path.join(dir, "preferences.json"),
        JSON.stringify(preferences),
        { mode: 0o600 },
      );
    else
      fs.writeFileSync(path.join(dir, "preferences.json"), "{}", {
        mode: 0o600,
      });
    const before = fs.readFileSync(path.join(dir, "preferences.json"), "utf8");
    return new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          path.join(__dirname, "../scripts/start.js"),
          "scripts/smoke.js",
          "--no-sandbox",
          "--disable-gpu",
        ],
        {
          cwd: path.join(__dirname, ".."),
          env: {
            ...process.env,
            OPENSKY_TEST_OCCUPIED_SHORTCUT: occupied || "",
            OPENSKY_TEST_PREFERENCES: before,
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      let output = "";
      child.stdout.on("data", (data) => (output += data));
      child.stderr.on("data", (data) => (output += data));
      child.on("error", reject);
      child.on("exit", (code, signal) => {
        if (code)
          reject(Error(`Restart smoke failed (${code}/${signal}):\n${output}`));
        else {
          assert.equal(
            fs.readFileSync(path.join(dir, "preferences.json"), "utf8"),
            before,
          );
          resolve();
        }
      });
    });
  };
  await run();
  await run(
    { wakeShortcut: "Control+Shift+K", pointerMode: "controller" },
    "Control+Shift+K",
  );
});
