// Open Places: one wording and one look for loading, empty, delayed, down and failed states (docs/DESIGN.md
// "Stale, Error and Retry").
//   stateNote(c, { what, ctx })   c is a civic-data get() entry ({ data, err }), or null while nothing has started.
//     loading → "Loading {what}…"
//     error   → "Couldn't load {what}." and a Retry button that forgets the failed loads and repaints (ctx.refresh)
//   stateNote(null, { state: "empty" | "delayed" | "down", what, ago, retryIn }) for the other states.
// Retry appears only for one-shot loads: a polled feed passes retryIn ("5 min") and says when it will try again instead.
import { el } from "../src/shared/ui.js";
import { retryFailed } from "./civic-data.js";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** the state of a get() entry: "loading", "error" or "ok" */
export const stateOf = (c) => (!c ? "loading" : c.err && c.data == null ? "error" : c.data == null ? "loading" : "ok");

export function stateNote(c, { what = "the data", ctx = null, state = null, ago = "", retryIn = "", cls = "" } = {}) {
  const s = state || stateOf(c);
  const text = s === "error" ? `Couldn't load ${what}.`
    : s === "empty" ? `No ${what} right now.`
    : s === "delayed" ? `${cap(what)} is delayed${ago ? `: last data ${ago}` : ""}.`
    : s === "down" ? `${cap(what)} isn't answering.${retryIn ? ` Trying again in ${retryIn}.` : ""}`
    : `Loading ${what}…`;
  const why = c?.err ? String(c.err.message || c.err) : "";
  const p = el("p", { class: `note cx-status civ-state ${cls}`.trim(), "data-state": s, ...(why ? { title: why } : {}) },
    s === "error" || s === "down" || s === "delayed" ? el("i", { class: "civ-state-dot", "aria-hidden": "true" }) : null, text);
  if (s === "error" && !retryIn) {
    p.append(" ", el("button", { type: "button", class: "civ-state-retry", onclick: (e) => {
      e.currentTarget.disabled = true; e.currentTarget.textContent = "Retrying…";
      retryFailed();
      (ctx?.refresh || (() => dispatchEvent(new HashChangeEvent("hashchange"))))();
    } }, "Retry"));
  }
  return p;
}
