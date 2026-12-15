const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { mkdirSync, mkdtempSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const {
  cliCommand,
  extractPoint,
  extractReply,
  runCli,
} = require("../app/cli");
const CliVision = require("../app/cli-vision");

test("extracts a desktop plan from text, wrappers and fences", () => {
  const plan = { answer: "", steps: [{ action: "scroll", dy: 400 }] };
  for (const text of [
    JSON.stringify(plan),
    'Here you go:\n```json\n{"answer":"","steps":[{"action":"scroll","dy":400}]}\n```',
    JSON.stringify({ text: JSON.stringify(plan) }),
    JSON.stringify({ response: { output: JSON.stringify(plan) } }),
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(plan) } }],
    }),
  ])
    assert.deepEqual(JSON.parse(extractReply(text)), plan);
  assert.throws(() => extractReply("no plan here"));
  assert.equal(extractPoint("```[(512, 300)]```"), "[512,300]");
  assert.throws(() => extractPoint("no point"));
});

test("finds the real CLI entry point on both platforms", () => {
  const dir = mkdtempSync(join(tmpdir(), "opensky-find-"));
  const bin = join(dir, "opencode");
  writeFileSync(bin, "#!/bin/sh\n");
  assert.deepEqual(cliCommand("opencode", { PATH: dir }, "linux"), {
    program: bin,
    prefix: [],
  });
  const appdata = mkdtempSync(join(tmpdir(), "opensky-npm-"));
  const npm = join(appdata, "npm");
  const gemini = join(npm, "node_modules", "@google", "gemini-cli", "bundle");
  const opencode = join(npm, "node_modules", "@opencode", "cli", "bin");
  mkdirSync(gemini, { recursive: true });
  mkdirSync(opencode, { recursive: true });
  const js = join(gemini, "gemini.js");
  writeFileSync(js, "");
  const exe = join(opencode, "opencode.exe");
  writeFileSync(exe, "");
  assert.deepEqual(
    cliCommand("geminicli", { APPDATA: appdata, PATH: "" }, "win32"),
    { program: "node.exe", prefix: [js] },
  );
  assert.deepEqual(
    cliCommand("opencode", { APPDATA: appdata, PATH: "" }, "win32"),
    { program: exe, prefix: [] },
  );
  assert.equal(
    cliCommand(
      "opencode",
      { APPDATA: mkdtempSync(join(tmpdir(), "x-")), PATH: "" },
      "win32",
    ),
    null,
  );
});

function child(reply, code = 0) {
  const proc = new EventEmitter();
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.stdout.destroy = proc.stderr.destroy = () => {};
  proc.killed = false;
  proc.kill = () => {
    proc.killed = true;
  };
  setImmediate(() => {
    proc.stderr.emit("data", Buffer.from(""));
    proc.stdout.emit("data", Buffer.from(reply));
    proc.emit("close", code);
  });
  return proc;
}

test("OpenCode and Gemini CLI calls use read-only, non-interactive flags", async () => {
  for (const provider of ["opencode", "geminicli"]) {
    const calls = [];
    const reply = JSON.stringify({
      answer: "Done",
      steps: [{ action: "scroll", dy: 300 }],
    });
    const out = await runCli(
      {
        provider,
        model: "test-model",
        prompt: "scroll down",
        image: "AA==",
      },
      (program, args, options) => {
        calls.push({ program, args, options });
        return child(reply);
      },
      () => ({ program: provider, prefix: [] }),
    );
    assert.deepEqual(JSON.parse(out).answer, "Done");
    const args = calls[0].args;
    if (provider === "opencode") {
      assert.equal(args[0], "run");
      assert.deepEqual(args.slice(2, 6), [
        "--format",
        "json",
        "--model",
        "test-model",
      ]);
      assert.ok(args.includes("--file"));
      assert.ok(args.some((a) => a.endsWith("screen.jpg")));
    } else {
      assert.equal(args[0], "-p");
      assert.deepEqual(args.slice(2, 6), ["-o", "json", "-m", "test-model"]);
      assert.deepEqual(args.slice(6), ["--approval-mode", "plan"]);
      assert.ok(args[1].includes("@"));
      assert.ok(args[1].includes("screen.jpg"));
    }
  }
});

test("CLI plans go through the validated desktop action loop", async () => {
  const events = [];
  const steps = [{ action: "scroll", dy: 300 }];
  const replies = [
    JSON.stringify({ answer: "", steps }),
    JSON.stringify({ answer: "At the next heading", steps: [] }),
  ];
  let calls = 0;
  const client = new CliVision(
    null,
    {
      provider: "opencode",
      model: "test",
      preferences: "",
      arm() {},
      cancel() {},
      status() {},
      done: (s) => events.push(s),
      frame: async () => "data:image/jpeg;base64,AA==",
      act: async (s) => events.push(s),
      error: (s) => events.push(s),
    },
    async ({ prompt, image }) => {
      if (!calls++) {
        assert.ok(prompt.includes("scroll"));
        assert.equal(image, "AA==");
      }
      return replies.shift();
    },
  );
  await client.ask("scroll down");
  assert.deepEqual(events, [steps, "At the next heading"]);
});

test("a cancelled CLI request kills its process", async () => {
  const controller = new AbortController();
  let killed = false;
  const pending = runCli(
    {
      provider: "geminicli",
      model: "test",
      prompt: "look",
      signal: controller.signal,
    },
    () => {
      const proc = new EventEmitter();
      proc.stdout = new EventEmitter();
      proc.stderr = new EventEmitter();
      proc.stdout.destroy = proc.stderr.destroy = () => {};
      proc.kill = () => {
        killed = true;
        proc.emit("close", null);
      };
      setImmediate(() => controller.abort());
      return proc;
    },
    () => ({ program: "fake", prefix: [] }),
  );
  await assert.rejects(pending, /Cancelled/);
  assert(killed);
});
