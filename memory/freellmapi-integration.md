---
name: freellmapi-integration
description: Integration of FreeLLMAPI as a connection provider in Opensky
metadata:
  type: project
---

Opensky integration for FreeLLMAPI (https://github.com/tashfeenahmed/freellmapi).
FreeLLMAPI exposes an OpenAI-compatible endpoint at http://localhost:3001/v1.
Integration requires adding it to app/setup.js (names, descriptions, loadProvider logic) and app/providers.js (variables, defaults, slots).
**Why:** User requested compatibility.
**How to apply:**
1. Update `names` and `descriptions` in `app/setup.js`.
2. Update `names`, `slots`, `variables`, `defaults` in `app/providers.js`.
3. Add `freellmapi` to the setup providers flow.
4. Verify OpenAI-compatible integration via `app/chat-completions.js` or similar paths.
[[freellmapi-integration]]
