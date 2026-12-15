# External Integrations

**Analysis Date:** 2026-12-15

## APIs & External Services

**[Language Models]:**

**OpenAI API** - Voice and text-based chat completions
- SDK/Client: Native `fetch` calls; `Authorization: Bearer <key>` header at `app/chat-completions.js:77`
- Auth: `OPENAI_API_KEY` env var at `app/providers.js:21`
- Key validation: Rejects keys starting with `sk-or-` (routes to OpenRouter) or `AIza|AQ.` (routes to Gemini Live) at `app/providers.js:162-163`
- Models: Default `gpt-realtime-2.1` at `app/providers.js:33`
- Endpoint: Chat completions via API requests at `app/chat-completions.js:72-95`

**OpenRouter** - Routing/API gateway for multiple LLM providers
- SDK/Client: `https://openrouter.ai/api/v1/chat/completions` at `app/openrouter.js:15`; `https://openrouter.ai/api/alpha/realtime` at `app/gemini-wire.js:106`
- Auth: `X-Title: Opensky` header + `Authorization: Bearer <key>` at `app/openrouter.js:16` and `app/gemini-wire.js:108`
- API key: `OPENROUTER_API_KEY` env var at `app/providers.js:24-25`
- Models: Filtered from OpenRouter model list at `app/providers.js:200-214`; default `google/gemini-4-neon` at `app/providers.js:36`
- Rate limit: 24000 ms per request at `app/openrouter.js:17` and `app/gemini-wire.js:109`

**Google Gemini Live** - Real-time multimodal (audio+video) API
- SDK/Client: WebSocket at `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=<key>` at `app/gemini.js:17-18`; `wss://openrouter.ai/api/alpha/realtime?model=<model>` at `app/gemini-wire.js:106-107`
- Auth: API key as query param `key=` at `app/gemini.js:17-18`; Bearer token at `app/gemini-wire.js:108`
- API key: `GEMINI_API_KEY` env var at `app/providers.js:26`
- Live models: `gemini-4-live`, `gemini-3.8-live` at `app/providers.js:28-30`
- Rate: 16000 ms at `app/gemini.js:19`

**Vercel AI Gateway** - AI routing and gateway layer
- SDK/Client: `https://ai-gateway.vercel.sh/v1/chat/completions` at `app/vercel.js:5-6`
- Auth: `AI_GATEWAY_API_KEY` env var at `app/providers.js:22`
- Models: Fetched from `/models` endpoint at `app/vercel.js:6-24`
- Gateway types: Vercel AI Gateway, Custom gateway, OpenAI-compatible API at `app/providers.js:4-8`

**OpenAI-compatible Custom Gateway** - Self-hosted or third-party compatible endpoint
- SDK/Client: User-provided `baseUrl` normalized via `gateway-url.js` at `app/vercel.js:48-50`
- Auth: `OPENSKY_CUSTOM_API_KEY` env var + `customSecret` config at `app/providers.js:23-25,93-99`
- Base URL: Must be HTTPS for remote; HTTP only allowed on localhost at `app/gateway-url.js:16-21`

## Data Storage

**Databases:**
- [Not detected - no persistent database usage in codebase]

**File Storage:**
- Local filesystem only; screenshots saved to `app.getPath("videos")` at `app/main.js:490-494`
- Tray icon at `app/assets/tray.png` at `app/main.js:906-909`

**Caching:**
- [Not detected - no explicit caching layer]

## Authentication & Identity

**Auth Provider:**
- Custom; no third-party OAuth provider
- API key-based authentication for each LLM provider (OpenAI, OpenRouter, Gemini, Vercel, Custom)
- OpenAI sign-in flow via `auth.openai.com` at `app/main.js:73-98`; `shell.openExternal(authUrl)` at `main.js:95`
- Credentials stored encrypted via `safeStorage` at `app/main.js:12,682-690`
- Key storage: `safeStorage.encryptString/decryptString` at `app/providers.js:95,175`

## Monitoring & Observability

**Error Tracking:**
- [Not detected - errors thrown and caught in try/catch blocks; no external error tracking service]

**Logs:**
- `console.warn` at `app/main.js:862` for preference read failures
- Status text UI updates at `app/main.js:130-131` (`status()` function)
- Tray toolTip updates at `app/main.js:143-144`, `app/main.js:312-313`

## CI/CD & Deployment

**Hosting:**
- Generic release hosting at `https://github.com/saadkamal/opensky/releases/latest/download/` at `package.json:40`
- electron-builder publishes to this URL via `package.json publish/` config

**CI Pipeline:**
- [Not detected - npm scripts for `check`, `audit:deps`, `test` but no CI config file found]

## Environment Configuration

**Required env vars:**
- `OPENROUTER_API_KEY` - OpenRouter API key
- `GEMINI_API_KEY` - Google Gemini API key
- `OPENAI_API_KEY` - OpenAI API key
- `AI_GATEWAY_API_KEY` - Vercel AI Gateway key
- `OPENSKY_CUSTOM_API_KEY` - Custom gateway key
- `OPENSKY_CUSTOM_BASE_URL` - Custom gateway base URL (required with API key)
- Platform service ports: `OPENSKY_STUDIO_PORT`, `OPENSKY_WHISPER_PORT`, `OPENSKY_MINICPM_PORT`, `OPENSKY_OLLAMA_PORT` (overrides defaults at `app/local-services.js:7-8`)

**Secrets location:**
- Encrypted via `safeStorage` in Electron; config persisted at `app.getPath("userData")/preferences.json` at `main.js:856-863`
- Base64-encoded in config at `app/providers.js:175`

## Webhooks & Callbacks

**Incoming:**
- [Not detected - no webhook endpoints configured]

**Outgoing:**
- [Not detected - no outgoing webhooks configured]

---

*Integration audit: 2026-12-15*