class WakeShortcut {
  constructor(shortcuts, toggle) {
    this.shortcuts = shortcuts;
    this.toggle = toggle;
    this.accelerator = null;
  }
  start(saved) {
    for (const candidate of [saved, "Control+Space", "Alt+Space"])
      if (candidate && this.replace(candidate)) break;
  }
  replace(accelerator) {
    if (typeof accelerator !== "string" || accelerator.length > 64)
      return false;
    const parts = accelerator.split("+");
    const key = parts.pop();
    if (
      !key ||
      !/^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right|Plus|Minus)$/.test(
        key,
      )
    )
      return false;
    const modifiers = new Set(parts);
    if (
      modifiers.size !== parts.length ||
      [...modifiers].some(
        (modifier) =>
          !["Command", "Control", "Alt", "Shift"].includes(modifier),
      ) ||
      (modifiers.has("Control") && modifiers.has("Alt")) ||
      (!modifiers.has("Control") &&
        !modifiers.has("Command") &&
        !modifiers.has("Alt") &&
        !/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key))
    )
      return false;
    if (accelerator === this.accelerator) return true;
    // Keep the previous binding live until the replacement registers.
    const previous = this.accelerator;
    let registered;
    try {
      registered = this.shortcuts.register(accelerator, this.toggle);
    } catch {
      registered = false;
    }
    if (!registered) return false;
    if (previous) this.shortcuts.unregister(previous);
    this.accelerator = accelerator;
    return true;
  }
  get label() {
    return this.accelerator
      ? this.accelerator.replaceAll("+", " + ").replace(/^Control/, "Ctrl")
      : "Tray only";
  }
}
module.exports = { WakeShortcut };
