// French text made fit for the BUSY Bar's fonts, which are printable ASCII only:
// accents are dropped (é -> e), « » become quotes, œ becomes oe. (From the Twin Feeds app.)

/** U+00C0..U+017F folded to one ASCII letter; '#' marks the few that take two (in MULTI). */
const LATIN =
  "AAAAAA#CEEEEIIIIDNOOOOOxOUUUUY##aaaaaa#ceeeeiiiidnooooo/ouuuuy#yAaAaAaCcCcCcCcDdDdEeEeEeEeEeGgGgGgGgHhHhIiIiIiIiIi##JjKkqLlLlLlLlLlNnNnNnnNnOoOoOo##RrRrRrSsSsSsSsTtTtTtUuUuUuUuUuUuWwYyYZzZzZzs";
const MULTI: Record<number, string> = {
  198: "AE", 222: "Th", 223: "ss", 230: "ae", 254: "th", 306: "IJ", 307: "ij", 338: "Oe", 339: "oe",
};

function fold(cp: number): string {
  if (cp < 0x80) return cp >= 0x20 ? String.fromCharCode(cp) : " ";
  if (cp === 0xab || cp === 0xbb) return '"';
  if (cp === 0xa0 || cp === 0x202f) return ""; // the thin spaces French puts before : ; ! ? and inside « »
  if (cp >= 0xc0 && cp < 0x180) {
    const c = LATIN.charAt(cp - 0xc0);
    return c === "#" ? MULTI[cp] || "" : c;
  }
  if (cp === 0x2019 || cp === 0x2018) return "'";
  if (cp === 0x201c || cp === 0x201d) return '"';
  if (cp >= 0x2010 && cp <= 0x2015) return "-";
  if (cp === 0x2026) return "...";
  return "";
}

/** The text as printable ASCII. */
export function ascii(s: string): string {
  const t = s.replace(/«\s*/g, '"').replace(/\s*»/g, '"');
  let out = "";
  for (let i = 0; i < t.length; i++) out += fold(t.charCodeAt(i));
  return out;
}

/** Upper case, accents included: the BUSY Bar's toUpperCase() leaves accented letters alone. */
export function asciiUpper(s: string): string {
  return ascii(s).toUpperCase();
}
