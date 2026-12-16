// Only restore a window we parked ourselves. User-initiated hides take priority.
class Visibility {
  constructor(win, { release, releaseWindowMs = 250 } = {}) {
    this.win = win;
    this.release = release || null;
    this.releaseWindowMs = releaseWindowMs;
    this.releasing = false;
    this.cancelRelease = null;
  }
  clearRelease() {
    this.releasing = false;
    this.cancelRelease?.();
    this.cancelRelease = null;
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
    this.releasing = true;
    let released = false;
    const finish = () => this.clearRelease();
    const onFocus = () => {
      if (released) return;
      released = true;
      this.win.removeListener?.("focus", onFocus);
      Promise.resolve(this.release())
        .catch(() => {})
        .finally(() => {
          if (!this.win.isDestroyed() && !this.win.isFocused()) finish();
        });
    };
    const onBlur = () => {
      if (released) finish();
    };
    const timer = setTimeout(finish, this.releaseWindowMs);
    timer.unref?.();
    this.win.on?.("focus", onFocus);
    this.win.on?.("blur", onBlur);
    this.cancelRelease = () => {
      clearTimeout(timer);
      this.win.removeListener?.("focus", onFocus);
      this.win.removeListener?.("blur", onBlur);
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
