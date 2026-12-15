# Codebase Concerns

**Analysis Date:** 2026-12-15

## Tech Debt

**[Core automation - native.js]**
- Issue: FFI loads system libraries (user32.dll, ApplicationServices) without sandboxing; on Windows calls `SendInput` that can be blocked by elevated windows; on macOS uses CGEventPost which requires Accessibility permissions
- Files: `app/native.js`, `app/input-guard.js`, `app/linux.js`
- Impact: Input automation may fail silently or throw "Windows blocked input to this window" / "macOS accessibility not enabled"; cross-platform consistency untested
- Fix approach: Add platform-specific guards; require explicit user consent before sending input; log when input is blocked

**[API key storage - providers.js]**
- Issue: Keys stored in Electron `safeStorage` but fall back to `basic_text` backend on Linux, leaving keys unencrypted; `readKey` decrypts with `storage.decryptString` — if backend is `basic_text`, data is persisted in plaintext on disk
- Files: `app/providers.js` (lines 89-99), `app/main.js` (line 132 `apiKey = () => readKey(...)`)
- Impact: On Linux with basic_text backend, API keys are stored unencrypted in user data directory
- Fix approach: Detect encryption availability; error if basic_text backend used; require keychain integration

**[Update mechanism trust boundary - updates.js]**
- Issue: Update check fetches from GitHub Releases API with no command/signature verification beyond SHA-512 in manifest; `verifyManifest` checks SHA-512 but if GitHub account compromised, all releases trusted; auto-update on Linux bypasses signature check if APPIMAGE set
- Files: `app/updates.js` (lines 77-270), `app/main.js` (lines 135-146)
- Impact: Malicious release could execute code during auto-update; no GPG signature verification
- Fix approach: Add GPG signature verification; require manual confirmation for all updates on Linux

## Known Bugs

**[Screen capture race on Linux - main.js]**
- Issue: `session.defaultSession.setDisplayMediaRequestHandler` captures screen without ensuring exclusive access; `desktopCapturer.getSources` may return stale sources between `will-navigate` and overlay ready state
- Files: `app/main.js` (lines 865-880)
- Impact: Screenshot may show outdated content; race with window resize/move
- Fix approach: Lock source during capture; use `primary().id` consistently

**[Codex subprocess env leak - codex.js]**
- Issue: `Server` constructor deletes `OPENAI_API_KEY`, `CODEX_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `AI_GATEWAY_API_KEY` from `process.env`, but does not delete other potentially sensitive env vars; child process inherits full env
- Files: `app/codex.js` (lines 45-51)
- Impact: Unintentional secrets may be sent to Codex CLI subprocess
- Fix approach: Explicitly whitelist only required env vars; delete all others

**[Input guard - win32 test mode - input-guard.js]**
- Issue: `permissions()` returns `"test"` for input/screen/mic on win32 without actually testing; `windowsTyping` iterates `vk 8-223` without skipping VK codes that may trigger OS-level shortcuts
- Files: `app/input-guard.js` (lines 38-69, 61-69)
- Impact: Permission checks lie; may allow unsupported actions; false confidence in permissions
- Fix approach: Actually test for accessibility/screen capture availability; add VK code guard comments

## Security Considerations

**[API key exposure in commands.js - programs lookup]**
- Issue: `programs` object maps app names to OS paths including URLs like `https://www.google.com` and `ms-settings:`; `openProgram` in main.js uses `shell.openExternal` which may launch unexpected URLs
- Files: `app/commands.js` (lines 4-19), `app/main.js` (lines 418-440)
- Impact: Malicious text input could trigger unexpected browser navigation or settings launches
- Fix approach: Whitelist allowed URL schemes; validate app names against known list before launch

**[Custom gateway URL trust - gateway-url.js]**
- Issue: `normalizeBaseUrl` validates URL format but does not verify TLS certificate pinning; accepts any HTTPS URL including self-signed; URL stored in plaintext preferences file
- Files: `app/gateway-url.js`, `app/providers.js` (lines 60-66 `customEnvRoot`)
- Impact: Man-in-the-middle on custom gateway; credentials sent over untrusted network
- Fix approach: Add certificate pinning; warn on first-use for non-standard HTTPS; store URL securely

**[Screen sharing privacy - realtime.js / gemini-wire.js]**
- Issue: Live models (Gemini Live, OpenAI Realtime) continuously capture screen and microphone; no visual indicator in UI when sharing is active; `ScreenStream` captures at 1fps without user confirmation each cycle
- Files: `app/realtime.js`, `app/gemini-wire.js`, `app/gemini.js`
- Impact: User may not know screen is being shared; private content could be captured
- Fix approach: Add persistent tray/icon indicator; require explicit "Start Sharing" each session; show overlay when capturing

**[Gemini key routing vulnerability - gemini.js]**
- Issue: `Gemini` constructor (line 82-83) allows key starting with `sk-` for non-direct provider, potentially accepting OpenAI keys for Gemini Live; no key format validation beyond prefix
- Files: `app/gemini.js` (lines 74-89)
- Impact: User may accidentally use OpenAI API key with Gemini Live, causing auth failures or unexpected charges
- Fix approach: Enforce key prefix per provider; show error with migration path

## Performance Bottlenecks

**[Screen capture interval too frequent - realtime.js]**
- Issue: `frameInterval = 1000` in `ScreenStream` (gemini-wire.js line 11) captures every ~1 second; on slow UI thread this blocks other operations; `prefetch` in Live (realtime.js line 131) runs every 350ms
- Files: `app/gemini-wire.js` (line 11), `app/realtime.js` (lines 131-151)
- Impact: CPU usage high on low-end devices; UI jank; increased bandwidth
- Fix approach: Make capture interval configurable; throttle when battery low; skip unchanged frames

**[Voice recognition polling interval - speech.js]**
- Issue: Whisper inference runs on every audio chunk; no caching of results; `transcribe` function (local-services.js line 159) processes every form submission
- Files: `app/local-services.js`, `app/speech.js`
- Impact: High CPU on transcription; delayed response
- Fix approach: Cache recent transcriptions; debounce; only transcribe on silence threshold

## Fragile Areas

**[Hyprland/xdotool dependency - linux.js]**
- Issue: `linux.js` requires `hyprctl`, `wtype`, `wlrctl`, `xdotool` binaries in PATH; no fallback if missing; `supported()` throws if Wayland without Hyprland
- Files: `app/linux.js` (lines 99-202, 101-103)
- Impact: App completely non-functional on new machines without manual install; no guidance
- Fix approach: Add binary detection at startup; suggest install command in error; package binaries in asar

**[koffi FFI fragility - native.js / codex.js]**
- Issue: `native.js` loads `user32.dll` / `ApplicationServices` via `ffi.load`; if system architecture mismatches (e.g., ARM64 on Windows), FFI fails at runtime with cryptic error; no version checking
- Files: `app/native.js` (lines 42-143), `app/codex.js`
- Impact: App crashes on unsupported platforms; hard to debug
- Fix approach: Add platform/arch detection; graceful degradation; clear error messages

**[Tesseract OCR single-threaded - local-vision.js]**
- Issue: Tesseract initialized once globally; no per-request isolation; concurrent requests share same engine causing race conditions; `availableKey` may return wrong key if config corrupted
- Files: `app/local-vision.js` (lines 85-191), `app/providers.js` (lines 46-74)
- Impact: OCR errors under concurrent use; crashes from shared state
- Fix approach: Per-request Tesseract instances; config validation on startup; lock around shared state

## Dependencies at Risk

**[koffi@^3.5.0 - native automation]**
- Issue: koffi FFI library has known issues with Electron sandbox; `ffi.load` may fail with sandbox violation; no fallback to native Node APIs
- Files: `package.json` (line 37 `@tesseract.js-data/eng`), `app/native.js` (line 2 `const ffi = require("koffi")`)
- Impact: App fails to start on sandboxed Electron builds; no graceful fallback
- Fix approach: Try Node native APIs first; fallback to koffi; document platform requirements

**[electron-updater@6.8.11 - update mechanism]**
- Issue: Electron-updater uses Squirrel.Windows for auto-update; `Squirrel peer` dependency issue; no checksum verification beyond SHA-512 in manifest; `verifyManifest` checks SHA-512 but compromised release account bypasses this
- Files: `package.json` (line 27 `electron-updater: 6.8.11`), `app/updates.js` (lines 237-268)
- Impact: Supply chain attack via compromised publisher; no GPG verification
- Fix approach: Migrate to GitHub Actions release publishing with signed releases; add user confirmation for all updates

**[tesseract-wasm dependency - local-vision.js]**
- Issue: Bundled wasm module ~26MB; no lazy loading; initial load blocks UI; only English language pack included; adding languages requires new build
- Files: `package.json` (line 30 `@tesseract.js-data/eng: 1.0.0`), `app/local-vision.js`
- Impact: Large app size; slow startup; language limitations
- Fix approach: Lazy-load wasm; allow language selection at runtime; use tesseract CLI as alternative

## Missing Critical Features

**[No enforced consent before desktop input]**
- Issue: No system-level prompt model must confirm before sending clicks/keystrokes; model can request actions without OS permission check; `act()` function (main.js line 441) sends input without verifying Accessibility/Screen Capture status
- Files: `app/main.js` (entire `act` function), `app/permissions.js`
- Impact: Model could act on malicious instructions; privacy violation; OS may block but user has no feedback
- Fix approach: Require explicit user consent before each action session; show permission status in bar overlay; block actions if permissions denied

**[No audit log of actions taken]**
- Issue: `act()` returns result but no persistent log of what was clicked/typed; `tray` menu only has show/stop/quit; no way to review what Opensky did during session
- Files: `app/main.js`, `app/updates.js`
- Impact: Unable to debug unexpected behavior; no accountability; hard to prove what actions were taken
- Fix approach: Write action log to user data directory (encrypted); expose in tray menu; retain for current session only

**[No per-connection key isolation]**
- Issue: `credentials()` in providers.js returns all keys in single object; `readKey` reads from env or storage without per-connection separation; custom gateway key shared across all custom connections
- Files: `app/providers.js` (lines 76-87), `app/main.js` (line 132)
- Impact: Changing one connection's key affects all; no way to have separate keys for OpenAI vs OpenRouter
- Fix approach: Per-connection key storage; separate config entries; clearer UI for key management

---
*Concerns audit: 2026-12-15*