// Use the same URL for the settings preview, credential lookup and requests.
// ponytail: private LAN IPs may use http for a local router; public hosts stay HTTPS-only.
function isLanIp(host) {
  const parts = host.replace(/^\[|\]$/g, "").split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  )
    return false;
  return (
    parts[0] === 10 ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168)
  );
}
function normalizeBaseUrl(value) {
  const input = typeof value === "string" ? value.trim() : "";
  const url = URL.parse(input);
  if (
    !url ||
    !/^https?:\/\/[^/]/i.test(input) ||
    /[\s\\?#]/.test(input) ||
    url.username ||
    url.password
  )
    throw Error(
      "Enter a base URL like https://gateway.example.com/v1 without credentials, a query or a fragment.",
    );
  if (
    url.protocol === "http:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    !isLanIp(url.hostname)
  )
    throw Error(
      "Use HTTPS for remote gateways. HTTP is only allowed on this computer or a private LAN address.",
    );

  // Accept a pasted Chat Completions URL without duplicating the route.
  const path = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/+chat\/completions$/, "");
  if (path.endsWith("/chat/completions"))
    throw Error("Enter the base URL without repeated /chat/completions paths.");
  return url.origin + path;
}

if (typeof module !== "undefined") module.exports = { normalizeBaseUrl };
