const test = require("node:test");
const assert = require("node:assert/strict");
const { TimedApproval, messages } = require("../app/controls/timed-approval");

function fakeClock() {
  let now = 0,
    id = 0;
  const timers = new Map();
  const add = (fn, ms, every) => {
    const key = ++id;
    timers.set(key, { fn, at: now + ms, every });
    return key;
  };
  return {
    now: () => now,
    setTimer: (fn, ms) => add(fn, ms, 0),
    repeat: (fn, ms) => add(fn, ms, ms),
    clearTimer: (key) => timers.delete(key),
    pending: () => timers.size,
    advance(ms) {
      const target = now + ms;
      for (;;) {
        let next;
        for (const [key, timer] of timers)
          if (timer.at <= target && (!next || timer.at < next[1].at))
            next = [key, timer];
        if (!next) break;
        const [key, timer] = next;
        now = timer.at;
        if (timer.every) timer.at += timer.every;
        else timers.delete(key);
        if (timers.has(key) || !timer.every) {
          if (!timer.every || timers.has(key)) timer.fn();
        }
      }
      now = target;
    },
  };
}

function make({ speaking = false, failed = false, cancelled = false } = {}) {
  const clock = fakeClock(),
    state = { speaking, failed, cancelled },
    decisions = [],
    explicit = [];
  const approval = new TimedApproval({
    shown: clock.now(),
    now: clock.now,
    setTimer: clock.setTimer,
    setInterval: clock.repeat,
    clearTimer: clock.clearTimer,
    cancelled: () => state.cancelled,
    speaking: () => state.speaking,
    failed: () => state.failed,
    onExplicit: (reason) => explicit.push(reason),
    onDecision: (allow) => decisions.push(allow),
  });
  return { clock, state, decisions, explicit, approval };
}

test("a painted timed prompt approves once after one second when voice is quiet", () => {
  const { clock, decisions, explicit, approval } = make();
  approval.start();
  clock.advance(999);
  assert.deepEqual(decisions, []);
  clock.advance(1);
  assert.deepEqual(decisions, [true]);
  assert.deepEqual(explicit, []);
  assert.equal(clock.pending(), 0);
});

test("pending speech that outlives the grace period falls back to explicit approval", () => {
  const { clock, state, decisions, explicit, approval } = make({
    speaking: true,
  });
  approval.start();
  clock.advance(1900);
  assert.deepEqual(decisions, []);
  assert.deepEqual(explicit, [messages.pending]);
  assert.equal(approval.explicit, true);
  clock.advance(5000);
  assert.deepEqual(
    decisions,
    [],
    "the timer must never approve after fallback",
  );
  state.cancelled = true;
  clock.advance(60);
  assert.deepEqual(decisions, [false], "a late recognized cancel still wins");
  assert.equal(clock.pending(), 0);
});

test("failed recognition falls back to explicit approval and never auto-runs", () => {
  const { clock, state, decisions, explicit, approval } = make({
    failed: true,
  });
  approval.start();
  clock.advance(1000);
  assert.deepEqual(explicit, [messages.failed]);
  assert.deepEqual(decisions, []);
  state.speaking = false;
  clock.advance(5000);
  assert.deepEqual(decisions, []);
  state.cancelled = true;
  clock.advance(60);
  assert.deepEqual(decisions, [false]);
});

test("speech that finishes inside the grace period can still auto-run unless it was cancel", () => {
  const finished = make({ speaking: true });
  finished.approval.start();
  finished.clock.advance(1000);
  assert.deepEqual(finished.decisions, []);
  finished.state.speaking = false;
  finished.clock.advance(60);
  assert.deepEqual(finished.decisions, [true]);
  const cancelled = make({ speaking: true });
  cancelled.approval.start();
  cancelled.clock.advance(1000);
  cancelled.state.speaking = false;
  cancelled.state.cancelled = true;
  cancelled.clock.advance(60);
  assert.deepEqual(cancelled.decisions, [false]);
});
