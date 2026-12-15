# Technology Stack

**Analysis Date:** 2026-12-15

## Languages

**Primary:**
- JavaScript [ES2024] - Core language throughout the codebase
- TypeScript [Not explicitly typed in package.json but .js files contain JS] - Used in provider configuration and model validation

**Secondary:**
- [Not detected beyond JS/TS]

## Runtime

**Environment:**
- Node.js >=22.13.0 - Engines field in package.json

**Package Manager:**
- npm [Default, lockfile not detected in exploration]

## Frameworks

**Core:**
- Electron [^45.7.0] - Main framework; `app/main.js` initializes BrowserWindow, tray, and IPC handlers. Electron APIs imported directly: `require("electron")` at `app/main.js:19`
- koffi [^3.5.0] - FFI library for native platform bindings; `app/native.js` loads platform-specific libs (quartz on macOS, user32.dll on Windows)

**Testing:**
- node --test [from package.json test script] - Node.js native test runner used for all `.test.js` files in `test/`

**Build/Dev:**
- electron-builder [^26.18.0] - Packaging and distribution; config at `package.json build/` section; creates ZIP and NSIS installers for Windows, DMG for macOS, AppImage/tar.gz for Linux
- prettier [^3.10.3] - Code formatting; `check` script runs `prettier --check`
- marked [18.4.1] - Markdown parser; referenced in scripts

## Key Dependencies

**Critical (package.json dependencies):**
- `@tesseract.js-data/eng` [1.0.0] - Tesseract OCR language data
- `electron-updater` [6.8.11] - Auto-update mechanism; `afterPack` script at `scripts/verify-package.js`
- `koffi` [^3.5.0] - FFI for native platform bindings (native.js)
- `tesseract-wasm` [0.11.0] - WebAssembly-based OCR engine
- `ws` [^8.23.2] - WebSocket client; used throughout Gemini Live, MiniCPM, and other WebSocket connections

**DevDependencies:**
- `@electron/asar` [4.3.4] - Electron archive handling
- `electron-builder` [^26.18.0] - See Build/Dev above
- `marked` [18.4.1] - See Testing above
- `prettier` [^3.10.3] - See Formatting above

## Configuration

**Build:**
- `package.json build/` - electron-builder configuration: appId, targets (zip/NSIS for Windows, zip/dmg for macOS, AppImage/tar.gz for Linux), icon, compression, artifact naming
- `package.json scripts/` - npm scripts for start, test, pack, dist, and various test targets

**Environment:**
- `.env`-style env vars referenced throughout: `process.env.OPENROUTER_API_KEY`, `process.env.GEMINI_API_KEY`, `process.env.OPENAI_API_KEY`, `process.env.VERCEL_GATEWAY_API_KEY`, `process.env.OPENSKY_CUSTOM_API_KEY`, platform-specific service ports in `app/local-services.js:4` (studio: 8080, whisper: 8178, minicpm: 9060, ollama: 11434)

**Key configs required:**
- API keys for each provider (OpenAI, OpenRouter, Google Gemini, Vercel AI Gateway, Custom gateway)
- Local service ports for Ollama, Whisper server, MiniCPM server, MonstarX Studio
- Electron platform-specific settings (ozone-platform x11 on Linux)

## Platform Requirements

**Development:**
- Node.js >=22.13.0
- npm or yarn
- Electron build tools (electron-builder)

**Production:**
- Packaged Electron app (zip/NSIS on Windows, DMG on macOS, AppImage/tar.gz on Linux)
- Platform-specific native libraries via koffi (user32.dll on Windows, ApplicationServices on macOS)

---

*Stack analysis: 2026-12-15*