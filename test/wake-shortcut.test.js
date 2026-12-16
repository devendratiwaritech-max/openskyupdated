const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
// Load the actual sandboxed preload with a minimal Electron boundary. Tests and
// the renderer therefore use exactly the same keyboard-event conversion path.
let bridge;
const load = Module._load;
Module._load = function (request, ...args) {
  if (request !== "electron") return load.call(this, request, ...args);
  return {
    contextBridge: {
      exposeInMainWorld(name, value) {
        assert.equal(name, "sky");
        bridge = value;
      },
    },
    ipcRenderer: { on() {}, send() {}, invoke() {} },
  };
};
require("../app/preload");
Module._load = load;
const fromKeyboardEvent = bridge.shortcut;
const { WakeShortcut } = require("../app/wake-shortcut");
const event = (code, key, modifiers = {}) => ({
  code,
  key,
  ...modifiers,
});
test("keyboard capture produces layout-independent modified accelerators", () => {
  assert.equal(
    fromKeyboardEvent(event("KeyK", "k", { ctrlKey: true, shiftKey: true })),
    "Control+Shift+K",
  );
  assert.equal(
    fromKeyboardEvent(event("KeyK", "k", { metaKey: true, altKey: true })),
    "Command+Alt+K",
  );
  assert.equal(
    fromKeyboardEvent(event("Space", " ", { ctrlKey: true })),
    "Control+Space",
  );
  assert.equal(fromKeyboardEvent(event("F9", "F9")), "F9");
  assert.equal(
    fromKeyboardEvent(event("NumpadAdd", "+", { ctrlKey: true })),
    "Control+Plus",
  );
});
test("capture ignores modifier presses, unmodified typing, and unsupported keys", () => {
  assert.equal(
    fromKeyboardEvent(event("ShiftLeft", "Shift", { shiftKey: true })),
    undefined,
  );
  assert.equal(fromKeyboardEvent(event("KeyA", "a")), undefined);
  // A Shift-only global shortcut would steal uppercase letters, shifted digits,
  // and punctuation from normal typing in other applications.
  for (const keyEvent of [
    event("KeyA", "A", { shiftKey: true }),
    event("Digit1", "!", { shiftKey: true }),
    event("Minus", "_", { shiftKey: true }),
    event("Space", " ", { shiftKey: true }),
  ])
    assert.equal(fromKeyboardEvent(keyEvent), undefined);
  assert.equal(
    fromKeyboardEvent(event("F9", "F9", { shiftKey: true })),
    "Shift+F9",
  );
  assert.equal(
    fromKeyboardEvent(event("KeyA", "a", { ctrlKey: true, shiftKey: true })),
    "Control+Shift+A",
  );
  assert.equal(
    fromKeyboardEvent(event("KeyA", "á", { ctrlKey: true })),
    "Control+A",
  );
  assert.equal(fromKeyboardEvent(event("Escape", "Escape")), null);
  assert.equal(
    fromKeyboardEvent(event("MediaPlayPause", "MediaPlayPause")),
    undefined,
  );
  assert.equal(
    fromKeyboardEvent({
      ...event("KeyO", "ö", { ctrlKey: true, altKey: true }),
    }),
    undefined,
  );
  assert.equal(
    fromKeyboardEvent({
      ...event("KeyO", "我", { ctrlKey: true }),
      isComposing: true,
    }),
    undefined,
  );
});
function harness(unavailable = []) {
  const active = new Map();
  const calls = [];
  return {
    active,
    calls,
    api: {
      register(key, fn) {
        calls.push(["register", key]);
        if (key === "Control+Shift+T")
          throw Error("Unavailable on this platform");
        if (unavailable.includes(key) || active.has(key)) return false;
        active.set(key, fn);
        return true;
      },
      unregister(key) {
        calls.push(["unregister", key]);
        active.delete(key);
      },
    },
  };
}
test("startup restores a custom shortcut with the existing fallback chain", () => {
  const { api, active } = harness();
  const wake = new WakeShortcut(api, () => {});
  wake.start("Command+Shift+O");
  assert.equal(wake.label, "Command + Shift + O");
  assert(active.has("Command+Shift+O"));
  const fallback = new WakeShortcut(api, () => {});
  fallback.start("Command+Shift+O");
  assert.equal(fallback.label, "Ctrl + Space");
});
test("an unavailable saved shortcut falls back only in memory", () => {
  const { api, active } = harness(["Command+Shift+O"]);
  const wake = new WakeShortcut(api, () => {});
  wake.start("Command+Shift+O");
  assert.equal(wake.accelerator, "Control+Space");
  assert.deepEqual([...active.keys()], ["Control+Space"]);
});
test("changing a conflicting shortcut preserves the current binding", () => {
  const { api, active, calls } = harness(["Control+K"]);
  const toggle = () => {};
  const wake = new WakeShortcut(api, toggle);
  wake.start("Control+Space");
  assert.equal(wake.replace("Control+K"), false);
  assert.equal(wake.replace("Control+Shift+T"), false);
  assert.equal(active.get("Control+Space"), toggle);
  assert.equal(wake.accelerator, "Control+Space");
  assert.deepEqual(calls, [
    ["register", "Control+Space"],
    ["register", "Control+K"],
    ["register", "Control+Shift+T"],
  ]);
  assert(
    !calls.some(
      ([method, key]) => method === "unregister" && key === "Control+K",
    ),
  );
});
test("successful rebinding releases the previous shortcut", () => {
  const { api, active } = harness();
  const wake = new WakeShortcut(api, () => {});
  wake.start("Control+Space");
  assert.equal(wake.replace("Alt+Shift+K"), true);
  assert.equal(wake.label, "Alt + Shift + K");
  assert.deepEqual([...active.keys()], ["Alt+Shift+K"]);
  assert.equal(wake.replace("Alt+Shift+K"), true);
  assert.deepEqual([...active.keys()], ["Alt+Shift+K"]);
});
test("invalid stored values cannot replace a working shortcut", () => {
  const { api, active } = harness();
  const wake = new WakeShortcut(api, () => {});
  wake.start("Control+Space");
  assert.equal(wake.replace(null), false);
  const unavailable = new WakeShortcut(api, () => {});
  assert.equal(unavailable.replace("Control+Space"), false);
  for (const value of [
    null,
    42,
    "Not a shortcut",
    "x".repeat(65),
    "Control+Control+A",
    "A",
    "Control+Alt+A",
    "Alt+Control+A",
    "Shift+Control+Alt+K",
    "Control+Shift+Control+K",
    "Control+Shift+Alt+K",
    "Alt+Shift+Control+K",
    "Shift+Command+Control+Shift+O",
    "Shift+A",
    "Shift+1",
    "Shift+Plus",
    "Shift+Minus",
    "Shift+Space",
  ])
    assert.equal(wake.replace(value), false);
  assert.deepEqual([...active.keys()], ["Control+Space"]);
});
