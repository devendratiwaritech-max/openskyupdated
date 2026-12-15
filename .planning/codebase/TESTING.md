# Testing Patterns

**Analysis Date:** 2026-12-15

## Test Framework

**Runner:**
- `node:test` (Node.js native test runner)
- Config: `package.json` `"test": "node --test"`
- Run commands:
  ```bash
  npm run test              # Run all tests
  npm run test:local        # Local provider check (node scripts/check-local.js)
  npm run test:gemini       # Gemini live check (node scripts/check-gemini.js)
  npm run test:chatgpt      # ChatGPT check (node scripts/start.js scripts/check-chatgpt.js)
  npm run test:scroll       # Scroll check (node scripts/start.js scripts/check-scroll.js)
  npm run check             # Runs prettier + node --test together
  ```

**Assertion Library:**
- `require("node:assert/strict")` — strict assertions
- `assert.equal()`, `assert.deepEqual()`, `assert.match()`, `assert.throws()`
- No third-party assertion library; Node built-in only

## Test File Organization

**Location:**
- `test/*.test.js` — all test files at project root
- No subdirectories within `test/`

**Naming:**
- `*.test.js` suffix on every test file
- Descriptive test names: `"fast path uses exact commands and preserves literal content"`, `"reject malformed actions before executing a batch"`

**Structure:**
```
test/
  core.test.js      # 8 tests — command validation + Live socket
  i18n.test.js      # 3 tests — language/translate i18n
  languages.test.js # 6 tests — language catalog + shortcuts
  input-guard.test.js # 8 tests — pointer/guard logic
  shortcuts.test.js # 5 tests — spoken command parsing
  local.test.js     # 9 tests — local services + Whisper
  core.test.js      # Live connection tests
  benchmarks.test.js # 4 tests — performance timing
  costs.test.js     # 1 test — cost tracking
  demo.test.js      # 2 tests — demo playback
  desktop-demo.test.js # 2 tests — desktop simulation
  early-transcription.test.js # 3 tests — Whisper transcription
  gemini.test.js    # 16 tests — Gemini provider logic
  onboarding.test.js # 12 tests — onboarding flow
  ollama.test.js    # 4 tests — Ollama local model
  subscription.test.js # 10 tests — subscription management
  updates.test.js   # 13 tests — update checking
  vercel.test.js    # 7 tests — Vercel AI Gateway
  custom-gateway.test.js # 4 tests — custom gateway
```

## Test Structure

**Suite Organization:**
Each test file follows the pattern:
```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { ... } = require("../app/module"); // relative to test file

test("descriptive test name", () => { ... });
```

**Patterns:**
- `test()` from `node:test` — the only test runner used
- `assert.*` from `node:assert/strict` — all assertions
- `t.after()` not used; `t` is not passed to test fn (uses `test()` API, not `tape`/`mocha`)
- `beforeEach` / `afterEach` — not observed; each test sets up its own state

**Example from `test/core.test.js`:**
```js
test("fast path uses exact commands and preserves literal content", () => {
  assert.equal(local("Open my Calendar").text, "calendar");
  assert.equal(local("type Hi, Sky!").text, "Hi, Sky!");
  assert.equal(local("scroll up 200").dy, -200);
  assert.equal(local("open mail and find lunch"), undefined);
  assert.equal(local("open constructor"), undefined);
});
```

**Example from `test/i18n.test.js`:**
```js
test("Korean regional variants select Korean and unsupported UI locales fall back to English", () => {
  for (const locale of ["ko", "ko-KR", "ko_KR", "KO-kp"])
    assert.equal(language(locale), "ko");
  for (const locale of ["en", "ja-JP", "kok", undefined])
    assert.equal(language(locale), "en");
  assert.equal(translate("en", "Start listening"), "Start listening");
  assert.equal(translate("ko", "Start listening"), "듣기 시작");
  assert.equal(translate("ko", "External diagnostic"), "External diagnostic");
});
```

## Mocking

**Framework:** None — Node.js native test runner only
- No `jest`, `mocha`, `vitest`, `sinon` observed
- Manual mocks/stubs created inline within test files

**Manual Mock Patterns:**
```js
class Socket extends EventEmitter {
  readyState = 0;
  sent = [];
  open() { this.readyState = 1; this.emit("open"); }
  close() { this.readyState = 3; }
  send(str) { this.sent.push(JSON.parse(str)); }
}
```

Used in `test/core.test.js` and `test/languages.test.js` to simulate WebSocket connections without real network calls.

**What to Mock:**
- WebSocket connections (Gemini Live, OpenAI Realtime) — use custom `EventEmitter`-based Socket class
- File system read/paths — `require("../app/phrases.json")` for fixed test data
- Electron APIs — not mocked in unit tests; integration tests use real Electron but in temp profiles

**What NOT to Mock:**
- Node built-in modules (`fs`, `path`, `util`) — just `require()` them directly
- JSON fixture data — loaded from `phrases.json` or test fixture files

## Fixtures and Factories

**Test Data:**
- `phrases.json` — the master phrasebook; loaded via `require("../app/phrases.json")` in tests
- Fixed JSON fixtures for API responses (e.g., blue/red image base64 in `test/gemini.test.js`)
- Inline object literals for config/prefs: `{ provider: "chatgpt", model: "mock", preferences: "" }`

**Location:**
- `app/phrases.json` — source of truth for all localized shortcut commands
- Test fixtures live alongside tests in `test/`

**Pattern from `test/languages.test.js`:**
```js
const phrases = require("../app/phrases.json");
const { languageCatalog, languageInstructions, languageCode, whisperLanguage } = require("../app/languages");
```

## Coverage

**Requirements:** None enforced — no `--coverage` flag, no coverage threshold in `package.json`

**View Coverage:**
```bash
npm run test              # runs tests; no coverage report generated
```

**Note:** Tests are run via `node --test` which does not produce coverage by default. No Istanbul or similar coverage tool is configured.

## Test Types

**Unit Tests:**
- `test/core.test.js` — command validation, socket setup
- `test/i18n.test.js` — i18n translate/language functions
- `test/languages.test.js` — language catalog, shortcut parsing
- `test/input-guard.test.js` — pointer movement guard logic
- `test/shortcuts.test.js` — spoken command → action mapping
- `test/local.test.js` — local services, Whisper transcription

**Integration Tests:**
- `test/onboarding.test.js` — full onboarding flow with provider selection
- `test/subscription.test.js` — saveConfig/readKey lifecycle
- `test/updates.test.js` — update checking flow
- `test/custom-gateway.test.js` — custom API gateway config
- `test/gemini.test.js` — Gemini provider behavior
- `test/vercel.test.js` — Vercel AI Gateway

**E2E Tests:**
- `scripts/smoke.js` — launches real Electron, checks UI state
- `scripts/check-local.js` — runs without real API keys
- `scripts/check-gemini.js` — requires GEMINI_API_KEY
- `scripts/check-chatgpt.js` — requires ChatGPT sign-in
- `scripts/check-scroll.js` — scroll action verification
- `scripts/check-languages.js` — language selection UI
- `scripts/check-languages.js` — language UI test

**Example smoke test pattern from `scripts/smoke.js`:**
Uses real Electron app in a temp profile, checks UI elements exist and are interactive.

## Common Patterns

**Async Testing:**
- `await client.ask("prompt")` — wait for model response
- `await client.receive(event)` — wait for socket message
- `flush()` from `node:timers/promises` — flush promised timers
- Tests are generally `async` functions when needed

**Error Testing:**
```js
assert.throws(() => saveConfig({}, { ...sample, key: "sk-or-invalid" }, storage, {}), /OpenRouter/);
```
- Expect specific error messages using regex matchers

**Parameterized-like Patterns:**
- `for` loops over locales/models to test multiple cases
- Each iteration asserts expected behavior

**State Isolation:**
- Each test file loads its own module requires
- No shared global state between test files (except `phrases.json` which is read-only)
- `t.after(() => bot.close())` pattern in `test/gemini.test.js` for cleanup