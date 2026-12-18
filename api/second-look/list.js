/* A Second Look: every house page, newest first, for Michael's builder.
   GET   header x-builder-key. Also used by the builder to check the password. */

const L = require("./_lib");

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "GET")) return;
  if (!(await L.authed(req, res))) return;
  res.setHeader("Cache-Control", "no-store");
  try {
    const [records, views] = await Promise.all([L.listRecords(), L.listViews().catch(() => ({}))]);
    records.forEach(r => { if (views[r.code]) r.views = views[r.code]; });
    return res.status(200).json({ ok: true, records });
  } catch (e) {
    return res.status(502).json({ ok: false, error: "store" });
  }
};
