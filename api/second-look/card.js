/* A Second Look: the link-preview picture for one house page (1200 x 630).
   GET ?c=K7QM3X   Used by share.js in the og:image tag, so a texted or posted link shows
   "A second look at <street>" with the home's cover photo, or Michael's photo when it has none.
   A page that is off or missing gets the general Second Look card instead. */

const fs = require("fs");
const path = require("path");
const L = require("./_lib");

const ROOT = process.cwd();
const file = p => fs.readFileSync(path.join(ROOT, "second-look", p));
const dataUri = (buf, type) => "data:" + type + ";base64," + buf.toString("base64");
const GENERIC = "/second-look/assets/og-second-look-home.jpg";

/* The cover photo, fetched here so a slow photo can't stall the picture. */
async function cover(url) {
  if (!/^https:\/\//.test(url || "")) return "";
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !/^image\/(jpeg|png)/.test(type)) return "";
    return dataUri(Buffer.from(await r.arrayBuffer()), type.split(";")[0]);
  } catch (e) { return ""; } finally { clearTimeout(t); }
}

const h = (type, style, children) => ({ type, props: { style, children } });

function card(rec, photo) {
  const street = rec.street || "";
  const size = street.length <= 15 ? 70 : street.length <= 20 ? 60 : street.length <= 26 ? 50 : 42;
  const logo = dataUri(file("assets/logo-light.png"), "image/png");
  return h("div", { width: 1200, height: 630, display: "flex", position: "relative", background: "#F6F5F2", fontFamily: "Supreme", color: "#0b0b0b" }, [
    h("div", { position: "absolute", right: 0, top: 0, width: 300, height: 630, background: "#0b0b0b" }),
    h("div", { position: "absolute", right: 76, top: 40, width: 404, height: 550, border: "2px solid #D9B641", borderRadius: "202px 202px 14px 14px" }),
    h("div", { position: "absolute", right: 92, top: 56, width: 372, height: 518, display: "flex", overflow: "hidden", borderRadius: "186px 186px 10px 10px" }, [
      { type: "img", props: { src: photo, width: 372, height: 518, style: { width: 372, height: 518, objectFit: "cover", objectPosition: "50% 15%" } } }
    ]),
    h("div", { position: "absolute", left: 72, top: 60, width: 610, height: 510, display: "flex", flexDirection: "column" }, [
      { type: "img", props: { src: logo, width: 177, height: 58, style: { width: 177, height: 58 } } },
      h("div", { marginTop: 44, color: "#AF8428", fontWeight: 700, fontSize: 17, letterSpacing: 3.4 }, "A SECOND LOOK AT"),
      h("div", { marginTop: 12, fontFamily: "Bespoke Slab", fontWeight: 800, fontSize: size, lineHeight: 1.04, letterSpacing: -0.8 }, street),
      h("div", { marginTop: 8, color: "#AF8428", fontFamily: "Bespoke Slab", fontWeight: 800, fontSize: 28 }, rec.city_zip || "Arizona"),
      h("div", { width: 64, height: 3, background: "#D9B641", marginTop: 24, marginBottom: 20 }),
      h("div", { fontSize: 23, lineHeight: 1.38, color: "#2a2b2e", fontWeight: 500, maxWidth: 560 }, "Price, product and marketing, seen from a buyer's side, in a free 15-minute walkthrough."),
      h("div", { marginTop: "auto", display: "flex", fontSize: 15, letterSpacing: 2.1, color: "#5d5f63", fontWeight: 500 }, [
        h("span", { color: "#0b0b0b", fontWeight: 700 }, "MICHAEL KARABATSOS"), h("span", { marginLeft: 10 }, "·   REALTOR®   ·   PAK HOME REALTY")
      ]),
      h("div", { marginTop: 10, fontSize: 15, letterSpacing: 2.7, color: "#AF8428", fontWeight: 700 }, "AZSIGNATUREHOMES.COM")
    ])
  ]);
}

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "GET")) return;
  const code = String((req.query && req.query.c) || "").toUpperCase();
  let rec = null;
  try { rec = L.CODE_RE.test(code) ? await L.getRecord(code) : null; } catch (e) { rec = null; }
  if (!rec || rec.show === "no") { res.setHeader("Cache-Control", "public, max-age=300"); res.statusCode = 302; res.setHeader("Location", GENERIC); return res.end(); }

  try {
    const { ImageResponse } = await import("@vercel/og");
    const photo = (await cover(L.photoList(rec.photos, rec.photo_url)[0])) || dataUri(file("assets/michael.jpg"), "image/jpeg");
    const img = new ImageResponse(card(rec, photo), {
      width: 1200, height: 630,
      fonts: [
        { name: "Bespoke Slab", data: file("fonts/og/bespoke-slab-800.ttf"), weight: 800, style: "normal" },
        { name: "Supreme", data: file("fonts/og/supreme-500.ttf"), weight: 500, style: "normal" },
        { name: "Supreme", data: file("fonts/og/supreme-700.ttf"), weight: 700, style: "normal" }
      ]
    });
    const buf = Buffer.from(await img.arrayBuffer());
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
    res.statusCode = 200;
    return res.end(buf);
  } catch (e) {
    res.statusCode = 302; res.setHeader("Location", GENERIC); return res.end();
  }
};
