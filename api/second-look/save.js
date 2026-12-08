/* A Second Look: create or update one house page.
   POST { record: {...} }   header x-builder-key
   No code in the record = a new house, and a new 6-character code is made for it.
   Answers with the saved record. */

const L = require("./_lib");

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "POST")) return;
  if (!(await L.authed(req, res))) return;

  const input = L.body(req).record || {};
  const rec = L.sanitize(input);
  const now = new Date().toISOString();

  try {
    if (input.code) {
      const code = String(input.code).toUpperCase();
      const old = await L.getRecord(code);
      if (!old) return res.status(404).json({ ok: false, error: "not-found" });
      rec.code = code;
      rec.created = old.created || now;
    } else {
      let code;
      for (let i = 0; i < 5; i++) {
        code = L.newCode();
        if (!(await L.getRecord(code))) break;
      }
      rec.code = code;
      rec.created = now;
    }
    if (!rec.street) return res.status(400).json({ ok: false, error: "street" });
    rec.type = rec.type || "expired";
    rec.show = rec.show || "yes";
    rec.updated = now;
    await L.putRecord(rec);
  } catch (e) {
    return res.status(502).json({ ok: false, error: "store" });
  }
  return res.status(200).json({ ok: true, record: rec });
};
