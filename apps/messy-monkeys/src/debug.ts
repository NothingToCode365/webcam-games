/** The skeleton overlay is a dev aid. `?debug=1` shows it; anything else hides it. */
export function isDebugEnabled(search: string): boolean {
  const query = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(query).get("debug") === "1";
}
