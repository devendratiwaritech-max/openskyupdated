// Distances use the logical screen coordinates reported by the desktop.
const limits = { sensitive: 5, standard: 10, controller: 16 };
function pointerMode(value, platform = process.platform) {
  if (typeof value === "string" && Object.hasOwn(limits, value)) return value;
  return platform === "win32" ? "standard" : "sensitive";
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// While executing, always measure from the intended position. An accepted
// offset must never let the next step drift farther from its target.
function movedDuringAction(mode, expected, current) {
  return distance(expected, current) > limits[pointerMode(mode)];
}

// Start fresh for each model wait. Only Controller follows gradual drift.
// Compare before following, and cap both the per-sample and total allowance
// so a long event-loop stall or a series of small moves can't hide a takeover.
function watchMovement(mode) {
  const limit = Math.max(6, limits[pointerMode(mode)]);
  let origin, anchor, previous;
  return (point, now = performance.now()) => {
    if (!origin) {
      origin = anchor = point;
      previous = now;
      return false;
    }
    const offset = distance(anchor, point);
    if (offset > limit) return true;
    if (mode === "controller") {
      if (distance(origin, point) > 64) return true;
      // Allow up to 25 logical pixels per second of slow stick drift.
      const allowance = Math.min(150, Math.max(0, now - previous)) / 40;
      previous = now;
      const fraction = offset ? Math.min(1, allowance / offset) : 0;
      anchor = {
        x: anchor.x + (point.x - anchor.x) * fraction,
        y: anchor.y + (point.y - anchor.y) * fraction,
      };
    }
    return false;
  };
}

// Windows sends a click wherever the cursor is. Use the user's tolerance to
// decide whether to retry a drifting pointer, never to accept a nearby click.
// Use the same coordinate space as SetCursorPos. A round trip through
// logical pixels can be lossy with fractional display scaling.
function alignWindowsPointer(
  target,
  current,
  screen,
  move,
  mode,
  readPhysical,
) {
  const atTarget = (p) => p.x === target.x && p.y === target.y;
  const physical = screen.dipToScreenPoint(target);
  const exact = (logical) =>
    readPhysical ? distance(physical, readPhysical()) === 0 : atTarget(logical);
  if (exact(current)) return;
  move(physical);
  const observed = screen.getCursorScreenPoint();
  if (exact(observed)) return;
  if (mode && !movedDuringAction(mode, target, observed)) {
    move(physical);
    if (exact(screen.getCursorScreenPoint())) return;
  }
  throw Error("Paused · The pointer moved off target");
}

async function settlePointer(
  physical,
  read,
  check,
  wait,
  now = () => performance.now(),
) {
  const deadline = now() + 80;
  for (let i = 0; i < 3 && distance(physical, read()) !== 0; i++) {
    await wait(12);
    await check();
    if (now() > deadline) throw Error("Paused \u00b7 Pointer check timed out");
  }
}

function windowsTyping(held) {
  for (let vk = 8; vk < 223; vk++) {
    // VK_GAMEPAD_A through VK_GAMEPAD_RIGHT_THUMBSTICK_LEFT are controller
    // states. A separately mapped keyboard key still counts as typing.
    if (vk >= 0xc3 && vk <= 0xda) continue;
    if (held(vk) < 0) return true;
  }
  return false;
}

// Only during the initial handoff. Later focus changes must still pause work.
function releaseWindowsBar(bar, driver, previous) {
  bar.blur();
  if (previous) driver.focus(previous);
  if (bar.isFocused() && bar.isVisible()) {
    bar.hide();
    bar.showInactive();
  }
}

function pauseReason(moved, driver, bar) {
  if (moved) return "Paused \u00b7 Pointer moved";
  if (driver.mouseDown?.()) return "Paused \u00b7 Mouse button held";
  if (driver.typing()) return "Paused \u00b7 Keyboard input detected";
  if (bar.isFocused()) return "Paused \u00b7 Opensky bar has focus";
  return null;
}

module.exports = {
  releaseWindowsBar,
  pauseReason,
  pointerMode,
  movedDuringAction,
  watchMovement,
  alignWindowsPointer,
  settlePointer,
  windowsTyping,
};
