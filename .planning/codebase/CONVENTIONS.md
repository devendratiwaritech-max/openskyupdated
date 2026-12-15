# Coding Conventions

**Analysis Date:** 2026-12-15

## Naming Patterns

**Files:**
- camelCase for utility and service files: `app/providers.js`, `app/languages.js`
- PascalCase for classes: `class Gemini`, `class Live`, `class LocalCommands`
- test files: `test/*.test.js` with descriptive names

**Functions:**
- camelCase: `languageCode()`, `whisperLanguage()`, `quickCommand()`, `local()`
- PascalCase for exported classes: `class LocalCommands`, `class Socket` (in test utils)
- Verbs for actions: `openProgram()`, `act()`, `saveConfig()`

**Variables:**
- camelCase throughout: `config`, `provider`, `locale`, `uid`, `errors`, `answers`
- Constants: `UPCASE_SNAKE_CASE` — not observed; uses plain camelCase
- Module-level: `const names`, `const defaults`, `const slots`, `const variables`

## Code Style

**Formatting:**
- Indent size: 2 spaces (`.editorconfig` confirms `indent_size = 2`)
- End of line: LF (`.editorconfig` confirms `end_of_line = lf`)
- Insert final newline: true (`.editorconfig` confirms `insert_final_newline = true`)
- UTF-8 charset (`.editorconfig` confirms `charset = utf-8`)
- Prettier handles formatting; `npm run check` runs prettier over `app scripts test package.json`

**Imports:**
- CommonJS `require()` throughout; no ESM `import` observed
- Grouped by: built-in Node modules, then `./` relative paths, then external
- Example: `const { languageCode } = require("./languages");`
- Default export at bottom of file via `module.exports = {...}`
- Named exports also via `module.exports = { key1, key2 }`

**Import Organization:**
1. Node built-in: `require("node:...")` or `require("...")` 
2. Project relative: `require("./relative-path")`
3. No path aliases or barrel files observed — each file imports directly

## Error Handling

**Patterns:**
- `throw Error("...")` throughout all `app/` source files
- Consistent message format: human-readable strings describing the failure
- No custom error classes observed; plain `Error` objects
- Try/catch blocks in async functions (e.g., `app/gemini.js`, `app/local-services.js`)
- Error propagation: `this.error(message)` in class patterns, callback-style `error: (s) => ...`

**Example from `app/commands.js`:**
```js
if (!s || !actions.includes(s.action)) throw Error("Unsupported action");
if (a === "scroll" && (!Number.isInteger(s.dy) || Math.abs(s.dy) > 3000))
  throw Error("Invalid scroll amount");
```

**Example from `app/providers.js`:**
```js
throw Error("Choose a model first.");
throw Error("Use a locally installed model.");
```

## Comments

**When to Comment:**
- JSDoc-style blocks: not observed in source; only `//` line comments
- Inline `//` comments for logic explanation (e.g., `// Keep local performance samples out of the public CI log` in `scripts/smoke.js`)

**JSDoc/TSDoc:**
- Not used in this CommonJS codebase
- Only inline `//` comments for intent

## Function Design

**Size:** Functions are small and focused (typically 10-40 lines)
**Parameters:** 1-4 parameters per function; `saveConfig()` takes 4 args (config, prefs, storage, env)
**Return Values:** 
- Most functions return the computed value or `undefined` on failure
- Some return boolean: `availableKey()` returns provider id or `undefined`
- Some return objects: `credentials()` returns `{ saved: {...}, env: ... }`

## Module Design

**Exports:**
- `module.exports = { key1, key2, ... }` pattern throughout
- No default exports observed; all exports are named
- Example: `module.exports = { availableKey, modelSettings, credentials, readKey, saveConfig, codexModels, routerModels, liveModels, defaults };`

**Barrel Files:**
- Not used; each module imports what it needs directly