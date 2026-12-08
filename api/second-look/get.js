/* A Second Look: the public read for one house page (the QR code's page).
   GET ?c=K7QM3X
   A page that Michael turned off answers "gone", so it disappears from the web right away. */

const L = require("./_lib");

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "GET")) return;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");

  const code = String((req.query && req.query.c) || "").toUpperCase();
  if (!L.CODE_RE.test(code)) return res.status(404).json({ ok: false, error: "not-found" });

  let rec;
  try { rec = await L.getRecord(code); }
  catch (e) { return res.status(502).json({ ok: false, error: "store" }); }

  if (!rec) return res.status(404).json({ ok: false, error: "not-found" });
  if (rec.show === "no") return res.status(410).json({ ok: false, error: "gone" });

  const out = {};
  L.ROW_COLUMNS.concat(L.PUBLIC_EXTRA).forEach(k => { if (rec[k]) out[k] = rec[k]; });
  /* The Maps Embed key is a browser key: Google only accepts it from the site's own addresses
     (set in Google Cloud), so it is safe on the page. It lives in Vercel, never in this repo. */
  const maps = String(process.env.GOOGLE_MAPS_EMBED_KEY || "").trim();
  return res.status(200).json({ ok: true, record: out, maps_key: /^[A-Za-z0-9_-]{20,60}$/.test(maps) ? maps : "" });
};
