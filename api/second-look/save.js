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
  let removed = [];

  try {
    if (input.code) {
      const code = String(input.code).toUpperCase();
      const old = await L.getRecord(code);
      if (!old) return res.status(404).json({ ok: false, error: "not-found" });
      rec.code = code;
      rec.created = old.created || now;
      /* Photos are added through photo.js; a save can only keep or remove them, never add new addresses. */
      const had = L.photoList(old.photos, old.photo_url);
      if (input.photos == null && input.photo_url == null) {
        if (had.length) { rec.photos = had.join(" "); rec.photo_url = had[0]; }
      } else {
        const keep = L.photoList(rec.photos, rec.photo_url).filter(u => had.indexOf(u) !== -1);
        if (keep.length) { rec.photos = keep.join(" "); rec.photo_url = keep[0]; } else { delete rec.photos; delete rec.photo_url; }
        removed = had.filter(u => keep.indexOf(u) === -1);
      }
      if (!rec.lat && old.lat && old.lng && !input.lat) { rec.lat = old.lat; rec.lng = old.lng; }
    } else {
      let code;
      for (let i = 0; i < 5; i++) {
        code = L.newCode();
        if (!(await L.getRecord(code))) break;
      }
      rec.code = code;
      rec.created = now;
      delete rec.photos; delete rec.photo_url;
    }
    if (!rec.street) return res.status(400).json({ ok: false, error: "street" });
    if (!rec.lat || !rec.lng) {
      const xy = await L.geocode([rec.street, rec.city_zip].filter(Boolean).join(", "));
      if (xy) { rec.lat = xy.lat; rec.lng = xy.lng; }
    }
    rec.type = rec.type || "expired";
    rec.show = rec.show || "yes";
    rec.updated = now;
    await L.putRecord(rec);
  } catch (e) {
    return res.status(502).json({ ok: false, error: "store" });
  }
  try { await L.delPhotos(removed); } catch (e) { /* a leftover file is harmless */ }
  return res.status(200).json({ ok: true, record: rec });
};
