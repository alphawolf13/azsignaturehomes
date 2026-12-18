/* A Second Look: shared helpers for the /api/second-look/* functions.
   Files that start with "_" are not turned into endpoints by Vercel.

   Vercel environment variables (all set by Kris in the Vercel dashboard, never in this repo):
     BUILDER_PASSWORD           the password Michael types on /second-look/build
     RENTCAST_API_KEY           public-record property data (lookup.js)
     BLOB_READ_WRITE_TOKEN      added automatically when a Blob store is connected to the project
     TURNSTILE_SECRET           already set for /api/lead; reused by second-look/lead.js
     GHL_SECOND_LOOK_WEBHOOK    inbound webhook of the GHL workflow for these leads
     GOOGLE_MAPS_EMBED_KEY      optional: Google Maps Embed key, locked to the site's addresses in Google Cloud.
                                Shows Street View and satellite on the house page. Without it the page uses
                                an OpenStreetMap map plus links that open Google Maps.

   Storage: one JSON file per house in Vercel Blob at second-look/records/<CODE>-<random>.json.
   Every save writes a new file and removes the older ones, so a page never shows a stale copy.
   Records hold property facts only. Never an owner's name, phone or email.
   For local tests, SL_STORE_DIR points the same functions at a folder instead of Blob. */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; /* no O, 0, I, 1 */
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const REC_PREFIX = "second-look/records/";
const PHOTO_PREFIX = "second-look/photos/";

/* Every field a record may hold. Matches the Listing Audit "pop-by row" columns,
   plus the fields the builder adds. Anything else sent in is dropped. */
const ROW_COLUMNS = ["code", "show", "type", "street", "city_zip", "beds", "baths", "sqft",
  "year_built", "lot", "feature", "list_date", "off_market_date", "days_on_market", "showings",
  "original_price", "last_price", "price_changes", "photo_count", "comps_count", "comps_window",
  "comps_ppsf_low", "comps_ppsf_mid", "comps_ppsf_high", "comps_dom_mid", "comps_sale_to_list_mid",
  "price_verdict", "price_note", "product_verdict", "product_note", "marketing_verdict",
  "marketing_note", "plan_1", "plan_2", "plan_3", "plan_4", "source_line", "photo_url",
  "status_checked"];
/* photos: up to 8 of Michael's own photo addresses, separated by spaces, cover first (photo_url = the cover).
   lat, lng: where the home is, from the public record, for the map and Street View. */
/* pc_front, pc_line, pc_note: Michael's postcard settings for this house (front style, message, short note).
   Never an owner's name: the postcard is always addressed to the Current Homeowner. */
const EXTRA = ["facts_source", "property_type", "photos", "lat", "lng", "pc_front", "pc_line", "pc_note", "created", "updated"];
const PUBLIC_EXTRA = ["facts_source", "property_type", "photos", "lat", "lng", "pc_front", "pc_line", "pc_note"];
const MAX_PHOTOS = 8;
const FIELDS = ROW_COLUMNS.concat(EXTRA);
const LONG = { pc_line: 320, pc_note: 160, price_note: 600, product_note: 600, marketing_note: 600, source_line: 400, photo_url: 500, photos: 4200 };

function clean(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 200);
}

function newCode() {
  const b = crypto.randomBytes(6);
  let s = "";
  for (let i = 0; i < 6; i++) s += CODE_CHARS[b[i] % CODE_CHARS.length];
  return s;
}

function body(req) {
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return req.body || {};
}

/* Builder password. Compared as hashes so the check takes the same time whatever is typed.
   A wrong password waits a moment before answering, which slows down guessing. */
async function authed(req, res) {
  const want = process.env.BUILDER_PASSWORD;
  if (!want) { res.status(500).json({ ok: false, error: "not-configured" }); return false; }
  const got = String(req.headers["x-builder-key"] || "");
  const h = s => crypto.createHash("sha256").update(s).digest();
  if (got && crypto.timingSafeEqual(h(got), h(want))) return true;
  await new Promise(r => setTimeout(r, 700));
  res.status(401).json({ ok: false, error: "wrong-password" });
  return false;
}

function onlyMethod(req, res, method) {
  if (req.method === method) return true;
  res.setHeader("Allow", method);
  res.status(405).json({ ok: false });
  return false;
}

function sanitize(input) {
  const out = {};
  FIELDS.forEach(k => { if (input[k] != null && input[k] !== "") out[k] = clean(input[k], LONG[k] || 200); });
  if (out.type) out.type = /fsbo/i.test(out.type) ? "fsbo" : "expired";
  if (out.show) out.show = /^(no|n|off|false|0)$/i.test(out.show) ? "no" : "yes";
  if (out.pc_front) out.pc_front = out.pc_front === "plain" ? "plain" : "auto";
  if (out.photo_url && !/^https:\/\//i.test(out.photo_url)) delete out.photo_url;
  const photos = photoList(out.photos);
  if (photos.length) { out.photos = photos.join(" "); out.photo_url = photos[0]; }
  else { delete out.photos; if (input.photos != null) delete out.photo_url; }
  ["lat", "lng"].forEach(k => {
    const n = Number(out[k]), lim = k === "lat" ? 90 : 180;
    if (out[k] && isFinite(n) && Math.abs(n) <= lim && n !== 0) out[k] = n.toFixed(6); else delete out[k];
  });
  return out;
}

/* The photo addresses in a record, cover first. Older records only had photo_url. */
function photoList(v, cover) {
  const list = String(v || "").split(/\s+/).filter(u => /^https:\/\/\S+$/i.test(u) && u.length <= 500);
  if (!list.length && cover && /^https:\/\//i.test(cover)) list.push(cover);
  return list.filter((u, i) => list.indexOf(u) === i).slice(0, MAX_PHOTOS);
}

/* ---------- storage: Vercel Blob in production, a local folder in tests ---------- */

function localDir() { return process.env.SL_STORE_DIR || ""; }
function blob() { return require("@vercel/blob"); }

async function listRecordBlobs(prefix) {
  if (localDir()) {
    const dir = path.join(localDir(), "records");
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f => (REC_PREFIX + f).startsWith(prefix)).map(f => {
      const p = path.join(dir, f);
      return { pathname: REC_PREFIX + f, url: "file:" + p, uploadedAt: fs.statSync(p).mtime, file: p };
    });
  }
  const { list } = blob();
  const all = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    all.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return all;
}

async function readBlob(b) {
  if (b.file) return JSON.parse(fs.readFileSync(b.file, "utf8"));
  const r = await fetch(b.url, { cache: "no-store" });
  if (!r.ok) throw new Error("read " + r.status);
  return r.json();
}

const codeOf = pathname => pathname.slice(REC_PREFIX.length, REC_PREFIX.length + 6);
const newest = (a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt);

async function getRecord(code) {
  if (!CODE_RE.test(code)) return null;
  const blobs = (await listRecordBlobs(REC_PREFIX + code + "-")).sort(newest);
  return blobs.length ? readBlob(blobs[0]) : null;
}

async function listRecords() {
  const latest = {};
  (await listRecordBlobs(REC_PREFIX)).sort(newest).forEach(b => {
    const c = codeOf(b.pathname);
    if (!latest[c]) latest[c] = b;
  });
  const recs = await Promise.all(Object.values(latest).map(b => readBlob(b).catch(() => null)));
  return recs.filter(Boolean).sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));
}

async function putRecord(rec) {
  const json = JSON.stringify(rec);
  const rand = crypto.randomBytes(4).toString("hex");
  const name = REC_PREFIX + rec.code + "-" + rand + ".json";
  const older = await listRecordBlobs(REC_PREFIX + rec.code + "-");
  if (localDir()) {
    const dir = path.join(localDir(), "records");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, rec.code + "-" + rand + ".json"), json);
    older.forEach(b => fs.unlinkSync(b.file));
    return;
  }
  const { put, del } = blob();
  await put(name, json, { access: "public", contentType: "application/json", addRandomSuffix: false, cacheControlMaxAge: 60 });
  if (older.length) await del(older.map(b => b.url));
}

async function putPhoto(code, buf, type) {
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const name = PHOTO_PREFIX + code + "-" + crypto.randomBytes(4).toString("hex") + "." + ext;
  if (localDir()) {
    const dir = path.join(localDir(), "photos");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, path.basename(name)), buf);
    return "https://local.test/" + name;
  }
  const { put } = blob();
  const r = await put(name, buf, { access: "public", contentType: type, addRandomSuffix: false });
  return r.url;
}

/* Removes photos Michael took off a page. Only files in this tool's own photo folder. */
async function delPhotos(urls) {
  const mine = (urls || []).filter(u => u.indexOf("/" + PHOTO_PREFIX) !== -1);
  if (!mine.length) return;
  if (localDir()) {
    mine.forEach(u => { const f = path.join(localDir(), "photos", path.basename(u)); if (fs.existsSync(f)) fs.unlinkSync(f); });
    return;
  }
  const { del } = blob();
  await del(mine);
}

/* ---------- page opens: how often a homeowner opened their page ----------
   One small file per house, and the numbers live in its name:
   second-look/views/<CODE>-<count>-<first>-<last>.txt (count padded to 6 digits, times in seconds).
   So the builder reads every house's count with one list call. Michael's own opens are never counted
   (the page skips the count on a phone or computer where the builder was unlocked). */
const VIEW_PREFIX = "second-look/views/";
const VIEW_RE = /^second-look\/views\/([A-HJ-NP-Z2-9]{6})-(\d{6})-(\d{10})-(\d{10})\.txt$/;

async function listViewBlobs(prefix) {
  if (localDir()) {
    const dir = path.join(localDir(), "views");
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(f => (VIEW_PREFIX + f).startsWith(prefix)).map(f => ({ pathname: VIEW_PREFIX + f, file: path.join(dir, f) }));
  }
  const { list } = blob();
  const all = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    all.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return all;
}

function parseView(pathname) {
  const m = VIEW_RE.exec(pathname);
  if (!m) return null;
  const iso = s => new Date(Number(s) * 1000).toISOString();
  return { code: m[1], count: Number(m[2]), first: iso(m[3]), last: iso(m[4]) };
}

/* { CODE: { count, first, last } } for every house that was opened at least once. */
async function listViews() {
  const out = {};
  (await listViewBlobs(VIEW_PREFIX)).forEach(b => {
    const v = parseView(b.pathname);
    if (v && (!out[v.code] || v.count > out[v.code].count)) out[v.code] = { count: v.count, first: v.first, last: v.last };
  });
  return out;
}

async function addView(code) {
  const older = await listViewBlobs(VIEW_PREFIX + code + "-");
  const now = Math.floor(Date.now() / 1000);
  let count = 0, first = now;
  older.forEach(b => { const v = parseView(b.pathname); if (v && v.count >= count) { count = v.count; first = Math.floor(new Date(v.first) / 1000); } });
  count = Math.min(count + 1, 999999);
  const name = code + "-" + String(count).padStart(6, "0") + "-" + String(first).padStart(10, "0") + "-" + String(now).padStart(10, "0") + ".txt";
  if (localDir()) {
    const dir = path.join(localDir(), "views");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), "1");
    older.forEach(b => { try { fs.unlinkSync(b.file); } catch (e) {} });
    return { count };
  }
  const { put, del } = blob();
  await put(VIEW_PREFIX + name, "1", { access: "public", contentType: "text/plain", addRandomSuffix: false, allowOverwrite: true });
  if (older.length) await del(older.map(b => b.url));
  return { count };
}


/* Where the home is, from the free U.S. Census geocoder (no key). Used when a record has no lat/lng,
   so every house page can show Street View. Returns { lat, lng } as 6-decimal strings, false when the address has no match, or null when the lookup failed. */
const GEOCODER = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
async function geocode(address) {
  address = String(address || "").trim();
  if (address.length < 6) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 3500);
  try {
    const r = await fetch(GEOCODER + "?benchmark=Public_AR_Current&format=json&address=" + encodeURIComponent(address), { signal: ctl.signal });
    if (!r.ok) return null;
    const d = await r.json();
    const m = d && d.result && d.result.addressMatches && d.result.addressMatches[0];
    if (d && d.result && Array.isArray(d.result.addressMatches) && !m) return false;
    const x = m && m.coordinates && Number(m.coordinates.x), y = m && m.coordinates && Number(m.coordinates.y);
    if (!isFinite(x) || !isFinite(y) || !x || !y || Math.abs(y) > 90 || Math.abs(x) > 180) return null;
    return { lat: y.toFixed(6), lng: x.toFixed(6) };
  } catch (e) {
    return null;
  } finally {
    clearTimeout(t);
  }
}

module.exports = { listViews, addView, geocode, delPhotos, clean, newCode, body, authed, onlyMethod, sanitize, photoList, getRecord, listRecords,
  putRecord, putPhoto, CODE_RE, ROW_COLUMNS, FIELDS, PUBLIC_EXTRA, MAX_PHOTOS };
