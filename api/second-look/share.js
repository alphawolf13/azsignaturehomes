/* A Second Look: the house page as link-preview readers see it (iMessage, Facebook, WhatsApp...).
   vercel.json sends only those readers here (by their user-agent); people get the normal static page.
   Same page, with the title and picture of this house in the preview tags.
   If anything goes wrong, it answers with the plain page, which still works. */

const fs = require("fs");
const path = require("path");
const L = require("./_lib");

const attr = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function setMeta(html, key, value, isName) {
  const a = isName ? "name" : "property";
  const re = new RegExp('<meta ' + a + '="' + key.replace(/[:]/g, "\\:") + '" content="[^"]*">');
  return html.replace(re, '<meta ' + a + '="' + key + '" content="' + attr(value) + '">');
}

module.exports = async function handler(req, res) {
  let html;
  try { html = fs.readFileSync(path.join(process.cwd(), "second-look", "home.html"), "utf8"); }
  catch (e) { res.statusCode = 302; res.setHeader("Location", "/"); return res.end(); }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");

  const code = String((req.query && req.query.c) || "").toUpperCase();
  let rec = null;
  try { rec = L.CODE_RE.test(code) ? await L.getRecord(code) : null; } catch (e) { rec = null; }

  if (rec && rec.show !== "no" && rec.street) {
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "www.azsignaturehomes.com").split(",")[0].trim();
    const origin = "https://" + host;
    const stamp = String(rec.updated || "").replace(/\D/g, "").slice(0, 14);
    const title = "A second look at " + rec.street + " | Michael Karabatsos";
    const desc = "Price, product and marketing for " + rec.street + ", seen from a buyer's side. Prepared by Michael Karabatsos, Arizona Signature Homes.";
    const img = origin + "/api/second-look/card?c=" + code + (stamp ? "&v=" + stamp : "");
    html = html.replace(/<title>[^<]*<\/title>/, "<title>" + attr("A second look at " + rec.street + " | Arizona Signature Homes") + "</title>");
    html = setMeta(html, "og:title", title);
    html = setMeta(html, "og:description", desc);
    html = setMeta(html, "og:image", img);
    html = setMeta(html, "og:image:alt", "A second look at " + rec.street + ". Michael Karabatsos, Arizona Signature Homes.");
    html = setMeta(html, "twitter:title", title, true);
    html = setMeta(html, "twitter:description", desc, true);
    html = setMeta(html, "twitter:image", img, true);
    html = html.replace('<meta name="twitter:card"', '<meta property="og:url" content="' + attr(origin + "/second-look/" + code) + '">\n<meta name="twitter:card"');
  }
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
  res.statusCode = 200;
  return res.end(html);
};
