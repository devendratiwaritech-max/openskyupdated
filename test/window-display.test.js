const test = require("node:test");
const assert = require("node:assert/strict");
const {
  displayForWindow,
  pinWindowDisplay,
} = require("../app/controls/window-display");
const { saveConfig } = require("../app/providers");

const primary = {
  id: 7,
  scaleFactor: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
};
const left = {
  id: 0,
  scaleFactor: 1.5,
  bounds: { x: -1000, y: 0, width: 1000, height: 800 },
};
const rect = { x: -1400, y: 800, width: 200, height: 300 };
function fixture() {
  const state = { displays: [primary, left], active: 9, rect, focused: false };
  const screen = {
    getAllDisplays: () => state.displays,
    dipToScreenRect: (_, bounds) =>
      bounds === left.bounds
        ? { x: -1500, y: 0, width: 1500, height: 1200 }
        : bounds,
  };
  const driver = {
    active: () => state.active,
    windowBounds: () => state.rect,
    windowOwner: () => state.owner ?? 42,
  };
  return {
    screen,
    state,
    pin: () =>
      pinWindowDisplay(
        screen,
        driver,
        state.active,
        driver.windowOwner(state.active),
        () => state.focused,
        "Display changed",
      ),
  };
}

test("match physical overlap, not logical coordinates, monitor order or cursor", () => {
  const { screen } = fixture();
  assert.equal(displayForWindow(screen, rect), left);
  assert.equal(displayForWindow(screen, { ...rect, x: -80, y: 0 }), primary);
  for (const area of [
    null,
    { ...rect, x: -2000 },
    { ...rect, width: 0 },
    { ...rect, x: -100, y: 0 },
  ])
    assert.equal(displayForWindow(screen, area), undefined);
});

test("only a matching capture source can back a pinned multi-display request", () => {
  const { pin } = fixture();
  const pinned = pin();
  const other = { display_id: "7" },
    match = { display_id: "0" };
  assert.equal(pinned.source([other, match]), match);
  for (const sources of [[], [other], [{ display_id: "" }], [match, match]])
    assert.equal(pinned.source(sources), undefined);
});

test("a lone virtual display may have a single anonymous source, not a conflicting ID", () => {
  const { state, pin } = fixture();
  state.displays = [left];
  const pinned = pin();
  const anonymous = { display_id: "" };
  assert.equal(pinned.source([anonymous]), anonymous);
  assert.equal(pinned.source([{ display_id: "7" }]), undefined);
});

test("a pinned request cannot follow focus, disconnection or a display change mid-command", () => {
  for (const change of [
    { active: 10 },
    { owner: 43 },
    { focused: true },
    { rect: null },
    { rect: primary.bounds },
    { displays: [primary] },
    { displays: [{ ...left, scaleFactor: 2 }] },
  ]) {
    const { state, pin } = fixture();
    const pinned = pin();
    Object.assign(state, change);
    assert.throws(() => pinned.check(), /Display changed/);
    assert.throws(
      () => pinned.source([{ display_id: "0" }]),
      /Display changed/,
    );
  }
});

test("display sharing requires opt-in and does not carry over to a new endpoint", () => {
  const prefs = {
    provider: "custom",
    model: "vision",
    baseUrl: "https://one.example/v1",
    key: "",
    preferences: "",
  };
  const initial = saveConfig({}, prefs, {}, {});
  assert.equal(initial.followWindow, false);
  const optedIn = { ...prefs, followWindow: true };
  const saved = saveConfig(initial, optedIn, {}, {});
  assert.equal(saved.followWindow, true);
  assert.equal(
    saveConfig(saved, { ...optedIn, baseUrl: "https://two.example/v1" }, {}, {})
      .followWindow,
    false,
  );
});
