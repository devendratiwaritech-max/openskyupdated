const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { Visibility, watchActiveWindow } = require("../app/visibility");

function fakeWindow() {
  const emitter = new EventEmitter();
  let destroyed = false;
  let visible = true;
  let focused = false;
  const assertAlive = () => {
    if (destroyed) throw new TypeError("Object has been destroyed");
  };
  return {
    on: (event, fn) => emitter.on(event, fn),
    removeListener: (event, fn) => emitter.removeListener(event, fn),
    listenerCount: (event) => emitter.listenerCount(event),
    isDestroyed: () => destroyed,
    isVisible: () => {
      assertAlive();
      return visible;
    },
    isFocused: () => {
      assertAlive();
      return focused;
    },
    getBounds: () => {
      assertAlive();
      return { x: 0, y: 0, width: 480, height: 94 };
    },
    hide: () => {
      assertAlive();
      visible = false;
    },
    showInactive: () => {
      assertAlive();
      visible = true;
    },
    setFocused: (value) => {
      focused = value;
      emitter.emit(value ? "focus" : "blur");
    },
    destroy: () => {
      destroyed = true;
    },
  };
}

test("Windows first paint after voice startup keeps the target focused", () => {
  const win = fakeWindow();
  const visibility = new Visibility(win);
  win.hide();
  visibility.showOnReady(assert.fail, true, "win32");
  assert.ok(win.isVisible());
  assert.ok(!win.isFocused());
  assert.ok(visibility.park());
  visibility.restore();
  win.setFocused(true);
  assert.equal(visibility.park(), false);
});

test("first paint never reveals a Windows bar already parked for capture", () => {
  const win = fakeWindow();
  const visibility = new Visibility(win);
  assert.ok(visibility.park());
  visibility.showOnReady(assert.fail, true, "win32");
  assert.ok(!win.isVisible());
  visibility.restore();
  assert.ok(win.isVisible());
});

test("ordinary Windows launches and other platforms still activate the bar", () => {
  for (const [platform, listening] of [
    ["win32", false],
    ["darwin", true],
    ["linux", true],
  ]) {
    const win = fakeWindow();
    const visibility = new Visibility(win);
    visibility.showOnReady(() => win.setFocused(true), listening, platform);
    assert.ok(win.isFocused());
  }
});

test("review reveals only a parked bar and preserves focus takeover", () => {
  const win = fakeWindow();
  const visibility = new Visibility(win);
  win.hide();
  visibility.review(true);
  assert.equal(win.isVisible(), false);
  win.showInactive();
  visibility.review(false);
  assert.equal(win.isVisible(), true);
  assert(visibility.park());
  visibility.review(true);
  assert(win.isVisible());
  assert(!win.isFocused());
  visibility.review(false);
  assert(!win.isVisible());
  visibility.review(true);
  win.setFocused(true);
  visibility.review(false);
  assert(win.isVisible());
  assert(win.isFocused());
  win.destroy();
  assert.doesNotThrow(() => visibility.review(false));
});

test("Visibility.park ignores a destroyed window instead of throwing", () => {
  const win = fakeWindow();
  const visibility = new Visibility(win);
  assert.equal(visibility.park(), true);
  visibility.restore();
  win.destroy();
  assert.equal(visibility.park(), false);
  assert.doesNotThrow(() => visibility.restore());
});

test("watchActiveWindow polls unfocused live windows and stops safely on destroy or stop()", async () => {
  const win = fakeWindow();
  let reads = 0;
  const stop = watchActiveWindow(
    win,
    () => {
      reads++;
    },
    10,
  );
  await delay(35);
  assert.ok(reads >= 1);

  win.setFocused(true);
  const whileFocused = reads;
  await delay(30);
  assert.equal(reads, whileFocused);

  win.setFocused(false);
  win.destroy();
  await delay(30);
  assert.equal(reads, whileFocused);
  stop();
});

test("watchActiveWindow cleanup stops polling immediately", async () => {
  const win = fakeWindow();
  let reads = 0;
  const stop = watchActiveWindow(
    win,
    () => {
      reads++;
    },
    10,
  );
  stop();
  await delay(30);
  assert.equal(reads, 0);
});

test("Visibility releases immediate compositor focus after showInactive without blocking later user focus", async () => {
  const win = fakeWindow();
  let releases = 0;
  const visibility = new Visibility(win, {
    releaseWindowMs: 40,
    release: async () => {
      releases++;
      await delay(5);
      win.setFocused(false);
    },
  });
  assert.equal(visibility.park(), true);
  visibility.restore();
  assert.equal(win.isVisible(), true);
  assert.equal(visibility.releasing, true);
  // Simulate Hyprland focusing the remapped XWayland window asynchronously.
  await delay(5);
  win.setFocused(true);
  await delay(15);
  assert.equal(releases, 1);
  assert.equal(win.isFocused(), false);
  assert.equal(visibility.releasing, false);
  assert.equal(win.listenerCount("focus"), 0);
  assert.equal(win.listenerCount("blur"), 0);

  // A subsequent deliberate user click must keep focus and never trigger release().
  win.setFocused(true);
  await delay(15);
  assert.equal(releases, 1);
  assert.equal(win.isFocused(), true);
});

test("Visibility.activate and timeout cancel pending focus release cleanly", async () => {
  const win = fakeWindow();
  let releases = 0;
  const visibility = new Visibility(win, {
    releaseWindowMs: 25,
    release: () => {
      releases++;
    },
  });
  assert.equal(visibility.park(), true);
  visibility.restore();
  // Explicit show() cancels the pending auto-release before focusing the bar.
  visibility.activate();
  win.setFocused(true);
  assert.equal(releases, 0);
  assert.equal(visibility.releasing, false);
  assert.equal(win.listenerCount("focus"), 0);

  // When the compositor does not steal focus (e.g. no_initial_focus), timeout cleans up.
  win.setFocused(false);
  assert.equal(visibility.park(), true);
  visibility.restore();
  assert.equal(visibility.releasing, true);
  await delay(40);
  assert.equal(releases, 0);
  assert.equal(visibility.releasing, false);
  assert.equal(win.listenerCount("focus"), 0);
  assert.equal(win.listenerCount("blur"), 0);
});

test("Visibility stops releasing immediately on rejection and isolates older release attempts", async () => {
  const win = fakeWindow();
  const attempts = [];
  const visibility = new Visibility(win, {
    releaseWindowMs: 200,
    release: () => {
      const p = Promise.withResolvers();
      attempts.push(p);
      return p.promise;
    },
  });

  // 1. A rejected release clears releasing right away instead of waiting for timeout.
  assert.equal(visibility.park(), true);
  visibility.restore();
  win.setFocused(true);
  assert.equal(attempts.length, 1);
  assert.equal(visibility.releasing, true);
  const waited = visibility.waitForRelease();
  attempts[0].reject(Error("compositor refused"));
  await waited;
  assert.equal(visibility.releasing, false);
  assert.equal(win.isFocused(), true);

  // 2. An older release finishing late cannot clear a newer restore attempt.
  win.setFocused(false);
  assert.equal(visibility.park(), true);
  visibility.restore();
  win.setFocused(true);
  assert.equal(attempts.length, 2);
  // Park and start a second restore while attempt #2 is still pending.
  win.setFocused(false);
  assert.equal(visibility.park(), true);
  visibility.restore();
  win.setFocused(true);
  assert.equal(attempts.length, 3);
  assert.equal(visibility.releasing, true);
  // Settle the older attempt (#2) — it must not clear attempt #3.
  attempts[1].reject(Error("stale failure"));
  await delay(10);
  assert.equal(visibility.releasing, true);
  // Now settle the active attempt (#3) with blur.
  const waited3 = visibility.waitForRelease();
  attempts[2].resolve();
  win.setFocused(false);
  await waited3;
  assert.equal(visibility.releasing, false);
});
