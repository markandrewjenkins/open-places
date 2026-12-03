// Open Places: the view state a shared link should bring back, kept in the address's query next to ?p= (the place):
//   f   the followed vehicle         f=ship:316001234 · air:c07a1b · ferry:316011408 · bus:v:victoria:9542
//   rt  the chosen transit route     rt=r:victoria:95
//   pk  park classes hidden (trails) pk=municipal,regional
//   L   layer chips that differ from the page's defaults   L=+radar,-cams
// The page itself stays in the hash (#topic/leaf/item), which modules already own. Rules:
//   - written with history.replaceState only, so a choice never adds a history entry and nothing listens for it
//   - a new page (another hash) drops them: they describe the page they were set on
//   - Back / Forward (a history traversal) keeps that entry's own values and offers them again
//   - a link's values are offered once ("pending") to the module that can restore them, when its data has landed
// Old links without these keys work as before. Docs: docs/DESIGN.md (Shareable Views).
export const VIEW_KEYS = ["f", "rt", "pk", "L"];
// readable values: keep ":" "," "+" "-" as they are (vehicle keys, lists)
const enc = (v) => encodeURIComponent(v).replace(/%3A/gi, ":").replace(/%2C/gi, ",").replace(/%2B/gi, "+");

const read = () => new URLSearchParams(location.search);
export const vsGet = (k) => read().get(k);

/** write the query (other keys kept, order kept); null / "" removes the key */
function write(q) {
  const s = [...q.entries()].map(([k, v]) => `${k}=${enc(v)}`).join("&");
  const url = `${location.pathname}${s ? `?${s}` : ""}${location.hash}`;
  if (url !== location.pathname + location.search + location.hash) { try { history.replaceState(history.state, "", url); } catch { /* sandboxed */ } }
}
export function vsSet(k, v) {
  const q = read();
  if (v == null || v === "") q.delete(k); else q.set(k, String(v));
  write(q);
}
/** drop every view key (a new page, a new place) */
export function vsClear() { const q = read(); for (const k of VIEW_KEYS) q.delete(k); write(q); pending.clear(); }

// ------------------------------------------------------------------ restore: values from a link or a traversal, taken once
const pending = new Map();
/** offer the address's values again (page load, Back / Forward); modules listen for "op-viewstate" */
export function vsArm() {
  pending.clear();
  for (const k of VIEW_KEYS) { const v = vsGet(k); if (v) pending.set(k, v); }
  if (pending.size) dispatchEvent(new CustomEvent("op-viewstate"));
}
export const vsPending = (k) => pending.get(k) ?? null;
/** take a pending value (once); test(v) can refuse it (not this module's) */
export function vsTake(k, test) {
  const v = pending.get(k);
  if (v == null || (test && !test(v))) return null;
  pending.delete(k);
  return v;
}

// a history traversal (Back / Forward) keeps the entry's values; any other navigation is a new page
// (replaceState fires "navigate" too, so only a traversal is noted, with its time; without the Navigation API every hash
// change counts as a new page: the values drop, the page itself still opens)
let traverseAt = -1e9;
try { globalThis.navigation?.addEventListener("navigate", (e) => { if (e.navigationType === "traverse") traverseAt = performance.now(); }); } catch { /* no Navigation API */ }
/** true once, right after a traversal (the console's onRoute asks when the page changes) */
export function vsTraversed() { const t = performance.now() - traverseAt < 1500; traverseAt = -1e9; return t; }

// Back / Forward between entries whose query differs (a view key written by replaceState) changes more than the fragment,
// so the browser fires popstate but no hashchange, and every hashchange listener (the console's router first) would miss
// the page change. When a popstate lands on a new hash and no real hashchange followed, announce one.
let seenHash = location.hash;
addEventListener("hashchange", () => { seenHash = location.hash; });
addEventListener("popstate", () => {
  if (location.hash === seenHash) return;
  const was = seenHash;
  setTimeout(() => { if (seenHash === was && location.hash !== was) dispatchEvent(new HashChangeEvent("hashchange", { oldURL: "", newURL: location.href })); }, 0);
});

vsArm();
