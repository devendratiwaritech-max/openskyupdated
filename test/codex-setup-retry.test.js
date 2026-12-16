const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { runInNewContext } = require("node:vm");

const source = readFileSync(path.join(__dirname, "../app/setup.js"), "utf8");
const start = source.indexOf("async function loadProvider(");
const end = source.indexOf('$("rescan").onclick', start);

function setup(responses) {
  const nodes = new Map();
  const $ = (id) => {
    if (!nodes.has(id))
      nodes.set(id, {
        hidden: true,
        replaceChildren() {},
        add() {},
      });
    return nodes.get(id);
  };
  $("provider").value = "chatgpt";
  const requests = [];
  const loadProvider = runInNewContext(
    source.slice(start, end) + "\nloadProvider",
    {
      $,
      Option: class {},
      generation: 0,
      prefs: {
        provider: "chatgpt",
        fallbackProvider: "api",
        credentials: {},
        liveModels: { api: ["fixture"] },
      },
      selected: () => $("provider").value,
      chatWhisper: () => false,
      usesWhisper: () => false,
      localProviders: [],
      descriptions: {},
      tr: (text, values) =>
        values ? text.replace("{detail}", values.detail) : text,
      message: (error) => error.message,
      warning() {},
      populate() {},
      checkChatSpeech() {},
      sky: {
        async invoke(method, login) {
          assert.equal(method, "account");
          requests.push(login);
          const result = responses.shift();
          if (result instanceof Error) throw result;
          return result;
        },
      },
    },
  );
  return { $, requests, loadProvider };
}

test("routing timeout keeps ChatGPT selected and retry does not sign in", async () => {
  const { $, requests, loadProvider } = setup([
    new Error("account/read failed: workspace routing discovery timed out"),
    [{ id: "fixture" }],
  ]);
  await loadProvider(false, true);
  assert.equal($("provider").value, "chatgpt");
  assert.equal($("fallback").hidden, true);
  assert.match(
    $("account").textContent,
    /Couldn’t connect to ChatGPT:.*routing discovery timed out/,
  );
  assert.equal($("login").textContent, "Retry");
  assert.equal($("login").hidden, false);
  assert.deepEqual(requests, [false]);
  await $("login").onclick();
  assert.deepEqual(requests, [false, false]);
  assert.equal($("account").textContent, "Connected to ChatGPT");
  assert.equal($("login").hidden, true);
});

test("a missing session still offers the normal sign-in action", async () => {
  const { $, requests, loadProvider } = setup([[], [{ id: "fixture" }]]);
  await loadProvider();
  assert.equal($("login").textContent, "Sign in ↗");
  await $("login").onclick();
  assert.deepEqual(requests, [false, true]);
});

test("a genuinely missing session still offers the onboarding fallback", async () => {
  const { $, loadProvider } = setup([[]]);
  await loadProvider(false, true);
  assert.equal($("provider").value, "api");
  assert.equal($("fallback").hidden, false);
});

for (const detail of [
  "Codex timed out during account/read",
  "Lost the connection to Codex.",
  "No available models",
  "",
]) {
  test(`a failed account check keeps ChatGPT selected: ${detail || "empty error"}`, async () => {
    const { $, requests, loadProvider } = setup([new Error(detail), []]);
    await loadProvider(false, true);
    assert.equal($("provider").value, "chatgpt");
    assert.equal($("fallback").hidden, true);
    assert.equal($("login").textContent, "Retry");
    await $("login").onclick();
    assert.deepEqual(requests, [false, false]);
    assert.equal($("login").textContent, "Sign in ↗");
  });
}

test("a failed retry never opens sign-in or changes providers", async () => {
  const { $, requests, loadProvider } = setup([
    new Error("Codex timed out during account/read"),
    new Error("Lost the connection to Codex."),
  ]);
  await loadProvider(false, true);
  await $("login").onclick();
  assert.deepEqual(requests, [false, false]);
  assert.equal($("provider").value, "chatgpt");
  assert.equal($("login").textContent, "Retry");
});

test("a signed-in account with no models is not reported as signed out", async () => {
  const main = readFileSync(path.join(__dirname, "../app/main.js"), "utf8");
  const from = main.indexOf("let auth;\nasync function account(");
  const to = main.indexOf("const localOnlyMessage", from);
  let closed = false;
  const account = runInNewContext(main.slice(from, to) + "\naccount", {
    codexModels: (data) => data,
    Server: class {
      async account() {
        return true;
      }
      async request(method) {
        assert.equal(method, "model/list");
        return { data: [] };
      }
      close() {
        closed = true;
      }
    },
  });
  await assert.rejects(account(false), /No available models/);
  assert.equal(closed, true);
});
