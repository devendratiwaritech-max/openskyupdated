// Windows can leave the bar focused after blur(). Before listening, hide it
// once, reopen without activation, and verify that the original target still
// holds foreground. Every visibility change and continuation rechecks whether
// the request was cancelled.
async function restoreWindowsFocus({
  bar,
  target,
  driver,
  cancelled = () => false,
  stop,
  tr,
  platform = process.platform,
}) {
  if (cancelled()) return false;
  if (
    platform !== "win32" ||
    !bar ||
    bar.isDestroyed() ||
    !bar.isVisible() ||
    !bar.isFocused()
  )
    return true;
  bar.hide();
  if (cancelled() || bar.isDestroyed()) return false;
  bar.showInactive();
  if (!target || bar.isFocused() || driver.active() !== target) {
    stop(tr("Paused · Focus the intended window and try voice again."));
    return false;
  }
  return true;
}
module.exports = { restoreWindowsFocus };
