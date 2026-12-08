/* A Second Look: Michael's own street photo for a house page.
   POST { code: "K7QM3X", image: "data:image/jpeg;base64,..." }   header x-builder-key
   The builder shrinks the photo on his phone first (about 1600 px wide), so it stays well under
   Vercel's 4.5 MB request limit. Answers with the photo's web address. */

const L = require("./_lib");

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX = 3 * 1024 * 1024;

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "POST")) return;
  if (!(await L.authed(req, res))) return;

  const b = L.body(req);
  const code = String(b.code || "").toUpperCase();
  if (!L.CODE_RE.test(code)) return res.status(400).json({ ok: false, error: "code" });

  const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image || ""));
  if (!m || TYPES.indexOf(m[1]) === -1) return res.status(400).json({ ok: false, error: "image" });
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length || buf.length > MAX) return res.status(400).json({ ok: false, error: "size" });

  try {
    const rec = await L.getRecord(code);
    if (!rec) return res.status(404).json({ ok: false, error: "not-found" });
    rec.photo_url = await L.putPhoto(code, buf, m[1]);
    rec.updated = new Date().toISOString();
    await L.putRecord(rec);
    return res.status(200).json({ ok: true, record: rec });
  } catch (e) {
    return res.status(502).json({ ok: false, error: "store" });
  }
};
