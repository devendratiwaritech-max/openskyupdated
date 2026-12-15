const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, writeFileSync, existsSync } = require("node:fs");
const { tmpdir, homedir } = require("node:os");
const { delimiter, join } = require("node:path");
const { randomUUID } = require("node:crypto");

const cliProviders = ["opencode", "geminicli"];
const cliModels = {
  opencode: "anthropic/claude-sonnet-4-5",
  geminicli: "auto",
};
const hints = {
  opencode: "Install OpenCode CLI, sign in, then refresh this connection.",
  geminicli: "Install Gemini CLI, sign in, then refresh this connection.",
};
const packages = {
  opencode: { dir: "@opencode/cli", bin: "bin/opencode" },
  geminicli: {
    dir: "@google/gemini-cli",
    bin: "bundle/gemini.js",
    node: true,
  },
};

// npm shims are .cmd/.ps1 on Windows. Use the real entry point so no shell is
// involved and user text can never be interpreted as part of a command.
function searchFolders(env = process.env, platform = process.platform) {
  const home = homedir();
  return [
    join(home, ".local", "bin"),
    join(home, ".opencode", "bin"),
    ...(platform === "win32"
      ? [join(env.APPDATA || home, "npm")]
      : ["/opt/homebrew/bin", "/usr/local/bin"]),
    ...(env.PATH || "").split(delimiter),
  ].filter(Boolean);
}
function cliCommand(provider, env = process.env, platform = process.platform) {
  if (!cliProviders.includes(provider)) throw Error("Unknown CLI provider.");
  const win = platform === "win32";
  const spec = packages[provider];
  const name = provider === "opencode" ? "opencode" : "gemini";
  const bin = spec.node ? spec.bin : spec.bin + (win ? ".exe" : "");
  for (const dir of searchFolders(env, platform)) {
    const pkg = join(dir, "node_modules", spec.dir, bin);
    if (existsSync(pkg))
      return spec.node
        ? { program: win ? "node.exe" : "node", prefix: [pkg] }
        : { program: pkg, prefix: [] };
    const native = join(dir, name + (win ? ".exe" : ""));
    if (existsSync(native)) return { program: native, prefix: [] };
  }
  return null;
}

// A model may answer in plain text, fenced JSON or a CLI-specific wrapper.
// Accept the last complete plan we can find, but only one with a valid shape.
function extractReply(text) {
  const unwrap = (value, depth = 0) => {
    if (typeof value === "string") {
      const s = value.trim();
      if (s.startsWith("{") && depth < 5) {
        try {
          return unwrap(JSON.parse(s), depth + 1);
        } catch {
          /* fall through to the raw string */
        }
      }
      return { text: s };
    }
    if (!value || typeof value !== "object" || depth > 5) return null;
    if (typeof value.answer === "string" && Array.isArray(value.steps))
      return value;
    for (const key of [
      "text",
      "response",
      "content",
      "output",
      "result",
      "message",
      "choices",
      "data",
    ]) {
      if (Object.hasOwn(value, key)) {
        const found = unwrap(value[key], depth + 1);
        if (found?.steps) return found;
      }
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = unwrap(item, depth + 1);
        if (found?.steps) return found;
      }
    }
    return null;
  };
  const source = String(text || "").trim();
  const direct = unwrap(source);
  if (direct?.steps) return JSON.stringify(direct);
  for (let end = source.length - 1; end >= 0; end--) {
    if (source[end] !== "}") continue;
    let depth = 0,
      string = false,
      escape = false;
    for (let i = end; i >= 0; i--) {
      const char = source[i];
      if (string) {
        if (escape) escape = false;
        else if (char === "\\") escape = true;
        else if (char === '"') string = false;
        continue;
      }
      if (char === '"') string = true;
      else if (char === "}") depth++;
      else if (char === "{") {
        depth--;
        if (!depth) {
          try {
            const found = unwrap(JSON.parse(source.slice(i, end + 1)));
            if (found?.steps) return JSON.stringify(found);
          } catch {
            /* keep scanning */
          }
          break;
        }
      }
    }
  }
  throw Error("The CLI did not return a desktop plan. Try a shorter request.");
}

function extractPoint(text) {
  const match = /\[\s*\(?\s*(\d{1,4})\s*,\s*(\d{1,4})\s*\)?\s*\]/.exec(
    String(text || ""),
  );
  if (!match)
    throw Error("The CLI did not return a point. Try a shorter request.");
  return `[${match[1]},${match[2]}]`;
}

function execute(
  program,
  args,
  { signal, cwd = tmpdir(), spawnFn = spawn } = {},
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Error("Cancelled"));
    let out = "",
      err = "",
      settled = false;
    const child = spawnFn(program, args, {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.("abort", abort);
      child.stdout?.destroy?.();
      child.stderr?.destroy?.();
      if (!child.killed) child.kill?.();
      error ? reject(error) : resolve(out);
    };
    const abort = () => finish(Error("Cancelled"));
    const timer = setTimeout(
      () => finish(Error("The CLI timed out. Try a shorter request.")),
      120000,
    );
    signal?.addEventListener?.("abort", abort, { once: true });
    child.on("error", () =>
      finish(Error("Could not launch the CLI. Check its installation.")),
    );
    child.stdout?.on("data", (data) => {
      out += data;
      if (out.length > 2000000) finish(Error("The CLI returned too much."));
    });
    child.stderr?.on("data", (data) => {
      err += data;
      if (err.length > 2000000) finish(Error("The CLI returned too much."));
    });
    child.on("close", (code) =>
      finish(
        code === 0
          ? null
          : Error(
              (err.trim().split("\n").pop() || "The CLI failed.").slice(0, 300),
            ),
      ),
    );
  });
}

async function runCli(
  { provider, model, prompt, image, point, signal },
  spawnFn = spawn,
  commandFn = cliCommand,
) {
  const found = commandFn(provider);
  if (!found)
    throw Error(hints[provider] || "Install the CLI and sign in first.");
  const dir = mkdtempSync(join(tmpdir(), "opensky-cli-" + randomUUID()));
  try {
    const files = [];
    let text = prompt;
    if (image) {
      const file = join(dir, "screen.jpg");
      writeFileSync(file, Buffer.from(image, "base64"));
      if (provider === "opencode") files.push("--file", file);
      else
        text +=
          "\nScreenshot: @" + file.replace(/\\/g, "/").replace(/ /g, "\\ ");
    }
    const args =
      provider === "opencode"
        ? [
            "run",
            text,
            "--format",
            "json",
            "--model",
            model || cliModels.opencode,
            ...files,
          ]
        : [
            "-p",
            text,
            "-o",
            "json",
            "-m",
            model || cliModels.geminicli,
            "--approval-mode",
            "plan",
          ];
    const output = await execute(found.program, [...found.prefix, ...args], {
      signal,
      cwd: dir,
      spawnFn,
    });
    return point ? extractPoint(output) : extractReply(output);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = {
  cliProviders,
  cliModels,
  cliCommand,
  extractReply,
  extractPoint,
  execute,
  runCli,
  hints,
};
