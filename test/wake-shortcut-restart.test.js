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
      );
    const preferencePath = path.join(dir, "preferences.json");
    const before = preferences ? fs.readFileSync(preferencePath, "utf8") : null;
    const electron = require("electron");
    assert.equal(typeof electron, "string", "Electron executable is required");
    assert.equal(fs.existsSync(electron), true, "Electron executable exists");
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    env.OPENSKY_TEST_OCCUPIED_SHORTCUT = occupied || "";
    env.OPENSKY_TEST_PREFERENCES = before || "";
    env.OPENSKY_TEST_USER_DATA = dir;
    return new Promise((resolve, reject) => {
      let output = "";
      let timer;
      let timedOut = false;
      let settled = false;
      const child = spawn(
        electron,
        ["scripts/smoke.js", "--no-sandbox", "--disable-gpu"],
        {
          cwd: path.join(__dirname, ".."),
          env,
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      timer = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, 45000);
      child.stdout.on("data", (data) => (output += data));
      child.stderr.on("data", (data) => (output += data));
      child.on("error", (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
      child.on("close", (code, signal) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (timedOut) reject(Error(`Restart smoke timed out:\n${output}`));
        else if (code !== 0 || signal)
          reject(Error(`Restart smoke failed (${code}/${signal}):\n${output}`));
        else {
          if (before === null)
            assert.equal(fs.existsSync(preferencePath), false);
          else assert.equal(fs.readFileSync(preferencePath, "utf8"), before);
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
