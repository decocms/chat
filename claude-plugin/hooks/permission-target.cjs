// What permission.sh sends with a permission ask for the room's "Aprovar sempre" rules (shared/approveRules.ts):
// the tool's name and the hostname of every URL in its input, never the input itself. Strict on purpose: each string
// of the input that is a whole URL counts, at any depth, so a rule for one host cannot approve an input that also
// names another host in some other field. A `url`-like field without a scheme (claude-in-chrome's navigate takes
// "example.com") counts as https. A host rule never matches an input with no URL.
const URL_KEY = /^(url|uri|href|link)$|(_url|Url|URL)$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const BARE = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]|$)/i;

/** Null when the input is too large to read whole (more than 500 values, deeper than 6, over 20 hosts): then no rule
 *  applies and the ask shows as usual. @param {unknown} tool @param {unknown} input
 *  @returns {{ tool: string, hosts: string[] } | null} */
module.exports = function permissionTarget(tool, input) {
  const hosts = new Set();
  let seen = 0,
    cut = false;
  const add = (value, key) => {
    const text = value.trim();
    const raw = SCHEME.test(text)
      ? text
      : URL_KEY.test(key) && BARE.test(text)
        ? `https://${text}`
        : "";
    if (!raw) return;
    // A URL with no host (file:///…) or one that does not parse still counts, as a host that no rule names.
    let host = "";
    try {
      host = new URL(raw).hostname.toLowerCase().replace(/\.$/, "");
    } catch {}
    hosts.add(host || "(none)");
  };
  const walk = (value, key, depth) => {
    if (++seen > 500 || depth > 6) {
      cut = true;
      return;
    }
    if (typeof value === "string") add(value, key);
    else if (Array.isArray(value))
      for (const item of value) walk(item, key, depth + 1);
    else if (value && typeof value === "object")
      for (const [k, item] of Object.entries(value)) walk(item, k, depth + 1);
  };
  walk(input, "", 0);
  const name = typeof tool === "string" ? tool : "";
  if (cut || hosts.size > 20 || !name || name.length > 200) return null;
  return { tool: name, hosts: [...hosts] };
};
