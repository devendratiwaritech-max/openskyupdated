// Decide whether a visible approval prompt may auto-run. Automatic approval is
// allowed only while cancellation is still trustworthy: a failed or still
// pending recognition leaves the prompt open for an explicit human decision.
const messages = {
  failed: "Voice cancellation failed. Choose Allow or Cancel.",
  pending: "Voice cancellation is still pending. Choose Allow or Cancel.",
};
class TimedApproval {
  constructor({
    shown,
    cancelled,
    speaking,
    failed,
    onExplicit,
    onDecision,
    now = Date.now,
    setTimer = setTimeout,
    setInterval: repeat = setInterval,
    clearTimer = clearTimeout,
    delay = 1000,
    grace = 1900,
  }) {
    Object.assign(this, {
      shown,
      cancelled,
      speaking,
      failed,
      onExplicit,
      onDecision,
      now,
      setTimer,
      repeat,
      clearTimer,
      delay,
      grace,
    });
  }
  start() {
    if (this.done || this.timer != null) return;
    this.timer = this.setTimer(() => this.check(), this.delay);
  }
  stop() {
    if (this.timer == null) return;
    this.clearTimer(this.timer);
    this.timer = null;
  }
  decide(answer) {
    if (this.done) return;
    this.done = true;
    this.stop();
    this.onDecision(answer);
  }
  explicitOnly(reason) {
    if (this.done || this.explicit) return;
    this.explicit = true;
    this.stop();
    this.onExplicit(messages[reason]);
    // Keep listening for a cancellation that was already being spoken, but
    // never approve without a human clicking Allow or using the keyboard.
    this.timer = this.repeat(() => {
      if (this.cancelled()) this.decide(false);
    }, 60);
  }
  check() {
    if (this.done) return;
    if (this.cancelled()) return this.decide(false);
    if (this.failed()) return this.explicitOnly("failed");
    if (this.speaking()) {
      if (this.now() - this.shown < this.grace) {
        this.timer = this.setTimer(() => this.check(), 60);
        return;
      }
      return this.explicitOnly("pending");
    }
    if (this.now() - this.shown < this.delay) {
      this.timer = this.setTimer(() => this.check(), 60);
      return;
    }
    this.decide(true);
  }
}
module.exports = { TimedApproval, messages };
