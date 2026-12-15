const { contextBridge, ipcRenderer: ipc } = require("electron");
// Sandboxed preloads only have a bundled require. Keep the accelerator
// conversion in the renderer instead of disabling the security sandbox.
contextBridge.exposeInMainWorld("sky", {
  shortcut: (event) => {
    if (event.key === "Escape") return null;
    if (event.isComposing || (event.ctrlKey && event.altKey)) return undefined;
    let key = /^Key[A-Z]$/.test(event.code)
      ? event.code.slice(3)
      : /^Digit[0-9]$/.test(event.code)
        ? event.code.slice(5)
        : event.key;
    if (["Control", "Alt", "Shift", "Meta"].includes(key)) return undefined;
    if (key?.length === 1) key = key.toUpperCase();
    const validKey =
      /^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right|Plus|Minus)$/;
    const named = {
      " ": "Space",
      ArrowUp: "Up",
      ArrowDown: "Down",
      ArrowLeft: "Left",
      ArrowRight: "Right",
      "+": "Plus",
      "-": "Minus",
    };
    key = named[key] || key;
    if (!key || !validKey.test(key)) return undefined;
    const prefix = [];
    if (event.ctrlKey) prefix.push("Control");
    if (event.metaKey) prefix.push("Command");
    if (event.altKey) prefix.push("Alt");
    if (event.shiftKey) prefix.push("Shift");
    // Do not let a letter, number, or editing shortcut take over normal typing.
    if (
      !(event.ctrlKey || event.metaKey || event.altKey) &&
      !/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key)
    )
      return undefined;
    return [...prefix, key].join("+");
  },
  on: (name, fn) => {
    if (["ui", "mark", "clear"].includes(name))
      ipc.on(name, (_, ...args) => fn(...args));
  },
  send: (name, ...args) => {
    if (
      ["resize", "stop", "hide", "result", "audio", "command", "warm"].includes(
        name,
      )
    )
      ipc.send(name, ...args);
  },
  invoke: (name, ...args) => {
    if (
      [
        "voice",
        "save",
        "settings",
        "checkUpdates",
        "automaticUpdates",
        "pointerMode",
        "wakeShortcut",
        "account",
        "routerModels",
        "gatewayModels",
        "localModels",
        "localSetup",
        "localGuide",
        "permissions",
        "testScreen",
        "getKey",
      ].includes(name)
    )
      return ipc.invoke(name, ...args);
  },
});
