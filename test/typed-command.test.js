const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname } = require("node:path");
const { compileFunction } = require("node:vm");
const { setImmediate: tick } = require("node:timers/promises");

function loadCommand(t, Client, driver = {}, cursor, desktop) {
  const ipcMain = new EventEmitter();
  ipcMain.handle = () => {};
  // Load the real command handler with no desktop, credentials, or provider.
  function stub(name, exports) {
    const id = require.resolve(name);
    const original = require.cache[id];
    require.cache[id] = { loaded: true, exports };
    t.after(() => {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    });
  }
  stub("electron", {
    ipcMain,
    app: { requestSingleInstanceLock: () => false, quit() {}, on() {} },
    globalShortcut: { isRegistered: () => true, unregister() {} },
    screen: { getCursorScreenPoint: cursor, ...desktop?.screen },
  });
  stub("../app/updates", { Updates: class {} });
  stub("../app/native", driver);
  stub("../app/linux", { linux: () => driver });
  stub("../app/controls/platform", {
    platformAccess: () => ({ close() {}, run: desktop?.snapshot }),
  });
  stub("../app/providers", {
    takeProviderEnvironment: () => ({}),
    availableKey: () => "chatgpt",
    readKey: () => "",
    modelSettings: () => ({}),
    liveModels: {},
  });
  stub("../app/codex", { Subscription: Client });
  const main = require.resolve("../app/main");
  t.after(() => delete require.cache[main]);
  if (desktop) {
    const load = compileFunction(
      `${readFileSync(main, "utf8")}\nbar = desktop.bar; previous = desktop.previous;
       config = { followWindow: true, shareControls: true };
       desktop.controlMap = () => guard.observation?.map;
       visibility = { park: () => false, restore() {} };`,
      ["require", "__dirname", "process", "desktop"],
      { filename: main },
    );
    desktop.ipc = ipcMain;
    t.after(() => ipcMain.emit("stop", { sender: desktop.bar.webContents }));
    load(
      createRequire(main),
      dirname(main),
      { platform: "win32", env: {}, argv: [] },
      desktop,
    );
  } else require("../app/main");
  const [command] = ipcMain.listeners("command");
  return command;
}

function pinnedCommand(context, options = {}) {
  const primary = { id: 1, bounds: { x: 0, y: 0, width: 800, height: 600 } };
  const left = { id: 2, bounds: { x: -800, y: 0, width: 800, height: 600 } };
  let focused = true;
  const state = {
    previous: 10,
    active: 10,
    cursor: options.cursor ?? { x: 100, y: 100 },
    captures: 0,
    requests: 0,
    scrolls: [],
    errors: [],
    snapshot: options.snapshot ?? (async () => null),
    screen: {
      getPrimaryDisplay: () => primary,
      getAllDisplays: () => [primary, left],
      dipToScreenRect: (_, bounds) => bounds,
      dipToScreenPoint: (point) => point,
    },
    bar: {
      isDestroyed: () => false,
      isFocused: () => focused,
      blur: () => {
        focused = false;
      },
      webContents: {
        send(_, name, data) {
          if (name === "status") state.errors.push(data);
          if (name === "media") {
            state.captures++;
            state.ipc.emit("result", null, data.id, "frame");
          }
        },
      },
    },
  };
  const driver = {
    active: () => state.active,
    windowOwner: () => state.owner ?? 42,
    focus: (handle) => {
      state.active = options.restore ?? handle;
    },
    windowBounds: () => left.bounds,
    typing: () => false,
    move: (point) => {
      state.cursor = point;
    },
    scroll: () => state.scrolls.push(state.cursor),
  };
  class Client {
    constructor(_, callbacks) {
      this.callbacks = callbacks;
      state.cancel = callbacks.cancel;
    }
    async ask() {
      if (options.scroll)
        return this.callbacks.act([
          { action: "scroll", dy: 120, ...options.scroll },
        ]);
      const frame = await this.callbacks.frame();
      state.hints = await this.callbacks.observe(frame);
      state.controls = await state.controlMap();
      state.requests++;
    }
    fail(message) {
      state.errors.push(message);
    }
    close() {}
  }
  const command = loadCommand(
    context,
    Client,
    driver,
    () => options.cursorRead?.() ?? state.cursor,
    state,
  );
  state.run = (text = "Describe this picture") => command(null, text);
  return state;
}

test("failed focus restoration cannot share the replacement window", async (context) => {
  const state = pinnedCommand(context, { restore: 11 });
  await state.run();
  assert.match(state.errors.at(-1), /Display changed/);
  assert.equal(state.captures, 0);
  assert.equal(state.requests, 0);
});

test("a focus switch during local pointing cannot start model fallback", async (context) => {
  const pending = Promise.withResolvers();
  const started = Promise.withResolvers();
  const state = pinnedCommand(context, {
    snapshot: () => {
      started.resolve();
      return pending.promise;
    },
  });
  const run = state.run("Point to the search button.");
  await started.promise;
  state.active = 11;
  pending.resolve(null);
  await run;
  assert.match(state.errors.at(-1), /Display changed/);
  assert.equal(state.captures, 0);
  assert.equal(state.requests, 0);
});

for (const outcome of ["owner changed", "takeover", "stable"]) {
  test(
    `unmatched local pointing: ${outcome}`,
    { timeout: 3000 },
    async (context) => {
      const pending = Promise.withResolvers();
      const started = Promise.withResolvers();
      const paused = Promise.withResolvers();
      let reads = 0;
      const state = pinnedCommand(context, {
        cursorRead: () => ({
          x: outcome === "takeover" ? ++reads * 100 : 0,
          y: 0,
        }),
        snapshot: () => {
          started.resolve();
          return pending.promise;
        },
      });
      const send = state.bar.webContents.send;
      state.bar.webContents.send = (channel, name, data) => {
        if (name === "status" && /You took control/.test(data))
          paused.resolve();
        send(channel, name, data);
      };
      const run = state.run("Point to the search button.");
      await started.promise;
      if (outcome === "owner changed") state.owner = 43;
      if (outcome === "takeover") await paused.promise;
      pending.resolve(null);
      await run;
      const expected = outcome === "stable" ? 1 : 0;
      assert.equal(state.captures, expected);
      assert.equal(state.requests, expected);
    },
  );
}

for (const outcome of ["switch", "cancel", "same window", "A-B-A", "reused"]) {
  test(`control lookup before sending a pinned frame: ${outcome}`, async (context) => {
    const pending = Promise.withResolvers();
    const started = Promise.withResolvers();
    const state = pinnedCommand(context, {
      snapshot: () => {
        started.resolve();
        return pending.promise;
      },
    });
    const run = state.run();
    await started.promise;
    if (outcome === "switch") state.active = 11;
    if (outcome === "cancel") state.cancel();
    if (outcome === "A-B-A") state.active = 11;
    const snapshot = {
      window: "local-token",
      handle: String(state.active),
      owner: outcome === "reused" ? 43 : 42,
      controls: [
        {
          id: "item",
          name: "Search",
          role: "button",
          x: -400,
          y: 100,
          width: 40,
          height: 30,
        },
      ],
    };
    if (outcome === "A-B-A") state.active = 10;
    pending.resolve(snapshot);
    await run;
    assert.equal(state.captures, 1);
    const stopped = outcome === "switch" || outcome === "cancel";
    assert.equal(state.requests, stopped ? 0 : 1);
    if (outcome === "same window") {
      assert.match(state.hints, /Search/);
      assert.doesNotMatch(state.hints, /local-token/);
      assert.equal(state.controls.length, 1);
    } else if (!stopped) {
      assert.equal(state.hints, "");
      assert.deepEqual(state.controls, []);
    }
    if (outcome === "switch")
      assert.match(state.errors.at(-1), /Display changed/);
  });
}

test("pinned scrolls check the final pointer; local shortcuts stay local", async (context) => {
  const outside = pinnedCommand(context, {
    scroll: {},
    cursor: { x: 0, y: 100 },
  });
  await outside.run();
  assert.match(outside.errors.at(-1), /Display changed/);
  assert.deepEqual(outside.scrolls, []);
  const inside = pinnedCommand(context, {
    scroll: {},
    cursor: { x: -800, y: 0 },
  });
  await inside.run();
  assert.deepEqual(inside.scrolls, [{ x: -800, y: 0 }]);
  const moved = pinnedCommand(context, { scroll: { x: 500, y: 500 } });
  await moved.run();
  assert.deepEqual(moved.scrolls, [{ x: -400, y: 300 }]);
  const local = pinnedCommand(context);
  await local.run("scroll down");
  assert.deepEqual(local.scrolls, [{ x: 100, y: 100 }]);
});

test("a late typed command failure cannot stop its replacement", async (t) => {
  const attempts = [];
  const errors = [];
  let restartOnAsk = false;
  class Client {
    constructor(_, callbacks) {
      this.interrupt = callbacks.cancel;
    }
    ask() {
      if (restartOnAsk) this.interrupt();
      const attempt = Promise.withResolvers();
      attempts.push(attempt);
      return attempt.promise;
    }
    fail(message) {
      errors.push(message);
    }
  }
  const command = loadCommand(t, Client);
  const first = command(null, "Describe this picture");
  await tick();
  const second = command(null, "Describe the other picture");
  await tick();
  assert.equal(attempts.length, 2);
  attempts[0].reject(Error("stale"));
  await first;
  assert.deepEqual(errors, []);
  attempts[1].reject(Error("current"));
  await second;
  assert.deepEqual(errors, ["current"]);

  // OpenAI Realtime interrupts synchronously at the start of ask().
  restartOnAsk = true;
  const third = command(null, "Describe the last picture");
  await tick();
  attempts[2].reject(Error("current after restart"));
  await third;
  assert.deepEqual(errors, ["current", "current after restart"]);
});

test("only a held Enter waits and takeover prevents dispatch", async (t) => {
  const attempts = [];
  class Client {
    constructor(_, callbacks) {
      this.interrupt = callbacks.cancel;
    }
    async ask(text) {
      attempts.push(text);
    }
  }
  let active = "first-window";
  let x = 0;
  let held = true;
  let change;
  const checks = [];
  const driver = {
    active: () => active,
    enterHeld: () => held,
    async waitForEnterRelease({ interrupted }) {
      checks.push(interrupted());
      change();
      const paused = interrupted();
      checks.push(paused);
      if (paused) throw Error("Paused · You took control");
    },
  };
  const command = loadCommand(t, Client, driver, () => ({ x, y: 0 }));
  change = () => (active = "replacement-window");
  await command(null, "Describe the first picture");
  change = () => (x += 80);
  await command(null, "Describe the second picture");
  assert.deepEqual(checks, [false, true, false, true]);
  assert.deepEqual(attempts, []);

  change = () => (held = false);
  await command(null, "Describe the third picture");
  // A button submit may have no foreground window as the bar blurs.
  active = null;
  await command(null, "Describe the fourth picture");
  assert.deepEqual(checks, [false, true, false, true, false, false]);
  assert.deepEqual(attempts, [
    "Describe the third picture",
    "Describe the fourth picture",
  ]);
});
