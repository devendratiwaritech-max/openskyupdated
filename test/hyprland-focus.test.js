const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  setImmediate: tick,
  setTimeout: delay,
} = require("node:timers/promises");

async function loadHyprFocusMain(t, onRelease) {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-focus-unit-"));
  t.after(() => fs.rmSync(userDir, { recursive: true, force: true }));

  const ipcMain = new EventEmitter();
  const handlers = new Map();
  ipcMain.handle = (name, fn) => handlers.set(name, fn);
  const app = new EventEmitter();
  Object.assign(app, {
    commandLine: { appendSwitch() {} },
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    getPreferredSystemLanguages: () => ["en-US"],
    getLocale: () => "en-US",
    getPath: () => userDir,
    quit() {},
    exit() {},
    relaunch() {},
  });

  const display = {
    id: 1,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1080 },
    scaleFactor: 1,
  };
  const screen = new EventEmitter();
  screen.getPrimaryDisplay = () => display;
  screen.getAllDisplays = () => [display];
  screen.getDisplayMatching = () => display;
  screen.getCursorScreenPoint = () => ({ x: 100, y: 100 });

  const windows = [];
  const statuses = [];
  class BrowserWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.bounds = {
        x: opts.x || 0,
        y: opts.y || 0,
        width: opts.width || 360,
        height: opts.height || 62,
      };
      this.visible = false;
      this.focused = false;
      this.destroyed = false;
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: { id: "main-" + windows.length },
        send: (ch, kind, msg) => {
          if (ch === "ui" && kind === "status") statuses.push(msg);
        },
        setWindowOpenHandler() {},
      });
      windows.push(this);
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents() {}
    loadFile(file) {
      this.file = path.basename(file);
    }
    getBounds() {
      return { ...this.bounds };
    }
    setBounds(next) {
      this.bounds = { ...this.bounds, ...next };
    }
    isDestroyed() {
      return this.destroyed;
    }
    isVisible() {
      return this.visible;
    }
    isFocused() {
      return this.focused;
    }
    show() {
      this.visible = true;
    }
    showInactive() {
      this.visible = true;
      // Simulate Hyprland auto-focusing the remapped XWayland bar.
      this.setFocused(true);
    }
    hide() {
      this.visible = false;
      this.focused = false;
    }
    focus() {
      this.setFocused(true);
    }
    blur() {
      this.setFocused(false);
    }
    setFocused(value) {
      this.focused = value;
      this.emit(value ? "focus" : "blur");
    }
  }

  const keys = [];
  const driver = {
    hypr: true,
    typing: () => false,
    cursor: async () => ({ x: 100, y: 100 }),
    monitor: async () => ({
      name: "DP-1",
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    }),
    screenshot: async () => Buffer.from("fake-png"),
    release: () => onRelease(bar),
    press: async (k) => keys.push(k),
    type: async (s) => keys.push(s),
  };

  const clients = [];
  class FakeClient {
    constructor(_, callbacks) {
      this.callbacks = callbacks;
      this.rate = 16000;
      clients.push(this);
    }
    async voiceReady() {}
    interrupt() {}
    close() {}
  }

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
    app,
    BrowserWindow,
    globalShortcut: {
      isRegistered: () => false,
      register: () => false,
      unregister() {},
      unregisterAll() {},
    },
    dialog: {},
    Notification: class {},
    ipcMain,
    screen,
    desktopCapturer: { getSources: async () => [] },
    session: { defaultSession: { setDisplayMediaRequestHandler() {} } },
    systemPreferences: {},
    safeStorage: { isEncryptionAvailable: () => false },
    clipboard: { write: async () => {} },
    ClipboardItem: class {},
    nativeImage: {
      createFromPath: () => ({ resize: () => ({}) }),
      createFromBuffer: () => ({
        isEmpty: () => false,
        getSize: () => ({ width: 1920, height: 1080 }),
        resize() {
          return this;
        },
        toJPEG: () => Buffer.from("jpg"),
      }),
    },
    shell: { openExternal() {}, openPath: async () => "" },
    Menu: { buildFromTemplate: () => ({}) },
    Tray: class extends EventEmitter {
      setToolTip() {}
      setContextMenu() {}
    },
  });
  stub("../app/updates", {
    Updates: class {
      schedule() {}
    },
  });
  stub("../app/login", {
    Login: class {
      launchedAtLogin() {
        return false;
      }
    },
    LOGIN_FLAG: "--login",
  });
  stub("../app/linux", { linux: () => driver });
  stub("../app/controls/platform", { platformAccess: () => ({ close() {} }) });
  stub("../app/providers", {
    takeProviderEnvironment: () => ({}),
    availableKey: () => "gemini",
    readKey: () => "synthetic-key",
    modelSettings: () => ({ gemini: "gemini-4-live" }),
    liveModels: { gemini: true },
    defaults: {},
    codexModels: [],
    credentials: () => ({}),
    saveConfig: (c) => c,
  });
  stub("../app/gemini", { Gemini: FakeClient });
  stub("../app/codex", {
    Subscription: FakeClient,
    Server: class {
      close() {}
    },
  });

  const prevPlatform = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { value: "linux" });
  t.after(() => Object.defineProperty(process, "platform", prevPlatform));

  const mainId = require.resolve("../app/main");
  t.after(() => {
    app.emit("will-quit");
    delete require.cache[mainId];
  });
  require("../app/main");
  await tick();

  const bar = windows.find((w) => w.file === "bar.html");
  bar.visible = true;
  bar.focused = false;
  return { bar, handlers, clients, keys, statuses, ipcMain };
}

test("Hyprland execute holds keys until restore blurs and sends zero keys when release fails or times out", async (t) => {
  let releaseBehavior = async (bar) => {
    bar.setFocused(false);
  };
  const env = await loadHyprFocusMain(t, (bar) => releaseBehavior(bar));

  // Connect live client so callbacks.prepare / preview / act are wired to main.js.
  await env.handlers.get("voice")();
  const { prepare, preview, act } = env.clients[0].callbacks;

  // 1. Rejected release after restore(): execute() must send zero keys and pause.
  releaseBehavior = async () => {
    throw Error("Hyprland refused focus change");
  };
  prepare();
  assert.equal(env.bar.isVisible(), false);
  preview();
  assert.equal(env.bar.isVisible(), true);
  assert.equal(env.bar.isFocused(), true);
  await assert.rejects(
    act([{ action: "press", text: "enter" }], true),
    /Paused · You took control/,
  );
  assert.deepEqual(env.keys, []);

  // 2. Deferred release: execute() holds key dispatch until the bar actually blurs.
  env.bar.setFocused(false);
  const deferred = Promise.withResolvers();
  releaseBehavior = () => deferred.promise;
  prepare();
  preview();
  assert.equal(env.bar.isFocused(), true);
  const pendingAct = act([{ action: "press", text: "down" }], true);
  await delay(20);
  assert.deepEqual(env.keys, [], "Key must wait while the bar still has focus");
  deferred.resolve();
  env.bar.setFocused(false);
  await pendingAct;
  assert.deepEqual(env.keys, ["down"]);

  // 3. Timed-out release that never blurs: execute() sends zero keys and pauses.
  env.keys.length = 0;
  releaseBehavior = () => new Promise(() => {});
  prepare();
  preview();
  assert.equal(env.bar.isFocused(), true);
  await assert.rejects(
    act([{ action: "press", text: "enter" }], true),
    /Paused · You took control/,
  );
  assert.deepEqual(env.keys, []);

  // 4. Cancelled while holding for a deferred release: sends zero keys even if blur follows.
  env.bar.setFocused(false);
  const cancelledDeferred = Promise.withResolvers();
  releaseBehavior = () => cancelledDeferred.promise;
  prepare();
  preview();
  assert.equal(env.bar.isFocused(), true);
  const cancelledAct = act([{ action: "press", text: "down" }], true);
  await delay(15);
  env.ipcMain.emit("stop");
  cancelledDeferred.resolve();
  env.bar.setFocused(false);
  await assert.rejects(cancelledAct, /Cancelled/);
  assert.deepEqual(env.keys, []);
});
