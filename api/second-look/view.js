/* A Second Look: counts one open of a house page.
   POST { c: "K7QM3X" }   no password: the house page calls it when a homeowner opens it.
   Only pages that exist and are on are counted. Nothing about the visitor is stored. */

const L = require("./_lib");

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "POST")) return;
  res.setHeader("Cache-Control", "no-store");
  const code = String(L.body(req).c || "").toUpperCase();
  if (!L.CODE_RE.test(code)) return res.status(404).json({ ok: false });
  try {
    const rec = await L.getRecord(code);
    if (!rec || rec.show === "no") return res.status(404).json({ ok: false });
    await L.addView(code);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: "store" });
  }
};
