// Only restore a window we parked ourselves. User-initiated hides take priority.
class Visibility {
  constructor(win, { release, releaseWindowMs = 250 } = {}) {
    this.win = win;
    this.release = release || null;
    this.releaseWindowMs = releaseWindowMs;
    this.releasing = false;
    this.releaseGen = 0;
    this.cancelRelease = null;
    this.releasePending = null;
  }
  clearRelease() {
    this.releaseGen++;
    this.releasing = false;
    const cancel = this.cancelRelease;
    this.cancelRelease = null;
    this.releasePending = null;
    cancel?.();
  }
  waitForRelease() {
    return this.releasePending || Promise.resolve();
  }
  activate() {
    this.parked = false;
    this.clearRelease();
  }
  // XWayland remaps on Hyprland can focus the bar even on showInactive().
  // Hand focus back once for that immediate remap without interfering with
  // an intentional show() or a later user click.
  revealInactive() {
    this.clearRelease();
    if (!this.release) {
      this.win.showInactive();
      return;
    }
    const gen = ++this.releaseGen;
    this.releasing = true;
    let released = false;
    const settled = Promise.withResolvers();
    this.releasePending = settled.promise;
    const finish = () => {
      if (this.releaseGen !== gen) return;
      this.clearRelease();
    };
    const onFocus = () => {
      if (released || this.releaseGen !== gen) return;
      released = true;
      this.win.removeListener?.("focus", onFocus);
      let pending;
      try {
        pending = Promise.resolve(this.release());
      } catch {
        finish();
        return;
      }
      pending.then(
        () => {
          if (
            this.releaseGen === gen &&
            (this.win.isDestroyed() || !this.win.isFocused())
          )
            finish();
        },
        () => {
          finish();
        },
      );
    };
    const onBlur = () => {
      if (released && this.releaseGen === gen) finish();
    };
    const timer = setTimeout(finish, this.releaseWindowMs);
    timer.unref?.();
    this.win.on?.("focus", onFocus);
    this.win.on?.("blur", onBlur);
    this.cancelRelease = () => {
      clearTimeout(timer);
      this.win.removeListener?.("focus", onFocus);
      this.win.removeListener?.("blur", onBlur);
      settled.resolve();
    };
    this.win.showInactive();
    if (!this.win.isDestroyed() && this.win.isFocused()) onFocus();
  }
  // Automatic listening can hand focus back before the first paint on Windows.
  showOnReady(activate, listening, platform = process.platform) {
    if (platform !== "win32" || !listening) return activate();
    if (!this.parked && !this.win.isDestroyed() && !this.win.isVisible())
      this.win.showInactive();
  }
  park(point) {
    if (this.win.isDestroyed() || !this.win.isVisible() || this.win.isFocused())
      return false;
    if (point) {
      const b = this.win.getBounds();
      if (
        point.x < b.x ||
        point.y < b.y ||
        point.x >= b.x + b.width ||
        point.y >= b.y + b.height
      )
        return false;
    }
    this.clearRelease();
    this.parked = true;
    this.win.hide();
    return true;
  }
  // Temporarily reveal a bar we hid for capture. Hide it again before
  // rechecking the target, unless the user has taken focus.
  review(visible) {
    if (!this.parked || this.win.isDestroyed()) return;
    if (visible) this.revealInactive();
    else {
      this.clearRelease();
      if (!this.win.isFocused()) this.win.hide();
    }
  }
  restore() {
    if (!this.parked) return;
    this.parked = false;
    if (!this.win.isDestroyed() && !this.win.isVisible()) this.revealInactive();
  }
}

function watchActiveWindow(win, onActive, intervalMs = 200) {
  const timer = setInterval(() => {
    if (win.isDestroyed()) {
      clearInterval(timer);
      return;
    }
    if (!win.isFocused()) onActive();
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

module.exports = { Visibility, watchActiveWindow };
