// Open Places: number, unit, plural and time formatting, one way everywhere (docs/DESIGN.md "Numbers, Units and Time").
//   unit(5.2, "km") → "5.2 km" with a no-break space, so a value never wraps away from its unit ("116 °F", "12 km/h")
//   fKm(v, dp)       km with one decimal under 10 km, else whole (pass dp = kmDp(list) to keep one style in a list)
//   signed(-14, 0, "%") → "−14%" (a real minus), signed(9) → "+9"; arrow(v) → "▲" / "▼" / ""
//   plural(3, "ship") → "3 ships"; plural(1, "ferry", "ferries") → "1 ferry"; noun(n, one, many) → the word alone
//   ago(t)  "just now" · "12 min ago" · "5 h ago" (under 48 h) · "3 d ago" (under a week) · then the date ("Nov 21")
//   rel(t)  the same without "ago" for tight spots ("now" · "12 min" · "5 h" · "3 d" · "Nov 21")
export const NBSP = " ";
export const MINUS = "−";
const f0 = (n) => (typeof n === "number" && Number.isFinite(n) ? n.toLocaleString("en-CA") : String(n ?? ""));

export const unit = (v, u) => `${v}${NBSP}${u}`;
/** one decimal for a list when any value is under 10 km, else whole kilometres */
export const kmDp = (vals) => (vals.some((v) => Number.isFinite(v) && v < 10) ? 1 : 0);
export const fKm = (v, dp = Number.isFinite(v) && v < 10 ? 1 : 0) => unit(Number.isFinite(v) ? v.toFixed(dp) : "—", "km");
/** a change with its sign: "+9", "−14", "±0" (dp decimals, optional suffix such as "%") */
export const signed = (v, dp = 0, suffix = "") => `${v > 0 ? "+" : v < 0 ? MINUS : "±"}${Math.abs(v).toFixed(dp)}${suffix}`;
export const arrow = (v) => (v > 0 ? "▲" : v < 0 ? "▼" : "");
/** a hyphen-minus at the front of a number → a real minus sign */
export const minus = (s) => String(s).replace(/^-(?=\d)/, MINUS);

export const noun = (n, one, many = `${one}s`) => (Math.abs(+n) === 1 ? one : many);
export const plural = (n, one, many) => `${f0(n)} ${noun(n, one, many)}`;

const DAY = 864e5;
/** an absolute date: "Nov 21", with the year when it isn't this year */
export function fDate(t) {
  const d = new Date(t), same = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(same ? {} : { year: "numeric" }) });
}
/** relative under a week, then the date */
export function ago(t, now = Date.now()) {
  const ms = now - +new Date(t);
  if (!Number.isFinite(ms)) return "";
  const m = Math.round(ms / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return `${m}${NBSP}min ago`;
  if (ms < 2 * DAY) return `${Math.round(m / 60)}${NBSP}h ago`;
  if (ms < 7 * DAY) return `${Math.round(ms / DAY)}${NBSP}d ago`;
  return fDate(t);
}
/** the short form, without "ago" */
export function rel(t, now = Date.now()) {
  const s = ago(t, now);
  return s === "just now" ? "now" : s.replace(/ ago$/, "");
}
/** true when rel / ago fell back to a date (no "ago" to add) */
export const isDate = (s) => /^[A-Z][a-z]{2} \d/.test(s);
