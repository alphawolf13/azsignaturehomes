/* A Second Look: settings and helpers shared by the house page, the builder and the hangers. */
window.SL_CONFIG = {
  // Where the QR codes point. Each house page is PUBLIC_ORIGIN + "/second-look/" + its code.
  PUBLIC_ORIGIN: "https://azsignaturehomes.com",
  PHONE_DISPLAY: "602-833-5172",
  PHONE_TEL: "+16028335172",
  // Cloudflare Turnstile site key for azsignaturehomes.com (public by design; the secret stays in Vercel).
  TURNSTILE_SITEKEY: "0x4AAAAAAFuH0Cb6k3l9vDFb",
  // "How I'd present your home" on every house page: Michael's own real marketing samples only
  // (photos, video stills or 3D tours from his past listings, files in second-look/assets/).
  // Up to 6, like { img: "assets/show-1.jpg", title: "Twilight photos", text: "One short line." }.
  // Empty = the section is hidden.
  SHOWCASE: [],
  // "The market right now" panel. Update monthly from the Phoenix REALTORS Local Market Update
  // (https://phoenix-public.stats.showingtime.com/docs/lmu/x/Phoenix), single-family. Empty items = hidden.
  MARKET: {
    title: "Buyers have more choice than a year ago",
    where: "City of Phoenix, single-family homes, November 2026",
    items: [
      ["3,196", "homes for sale, up 18.2% from a year ago"],
      ["4.0", "months of supply, up from 3.2"],
      ["67 days", "typical time on the market until sale"],
      ["97.9%", "of list price, what sellers got on average"]
    ],
    source: "Phoenix REALTORS Local Market Update, November 2026. ARMLS data, current as of December 3, 2026."
  },
  // Real Google reviews only, word for word, with the reviewer's name as shown on Google. Empty = hidden.
  REVIEWS: [
    { text: "Michael made the home buying process simple and stress-free. He was patient, always available, and truly cared about finding the right home for me. Highly recommend!", name: "Miranda" },
    { text: "Patient, knowledgeable and a great guide in this homebuying journey.", name: "Joe Sanders" }
  ]
};

window.SL = (function () {
  const KEY = "sl-builder-key";
  const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(/[$,%\s]/g, "")); return isNaN(n) ? null : n; };
  const money = v => { const n = num(v); return n === null ? "" : "$" + Math.round(n).toLocaleString("en-US"); };
  const perFt = v => { const n = num(v); return n === null ? "" : "$" + n.toFixed(2); };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pageUrl = code => window.SL_CONFIG.PUBLIC_ORIGIN + "/second-look/" + encodeURIComponent(code);
  /* Links inside the site (the preview build has no server, so it uses plain file links). */
  const pagePath = code => window.SL_DEMO ? "home.html?c=" + code : "/second-look/" + code;
  const hangerPath = codes => (window.SL_DEMO ? "hangers.html" : "/second-look/hangers") + "?c=" + codes.join(",");
  const postcardPath = codes => (window.SL_DEMO ? "postcards.html" : "/second-look/postcards") + "?c=" + codes.join(",");

  /* The code in the address: /second-look/K7QM3X, or ?c=K7QM3X */
  function codeFromLocation() {
    const m = /\/second-look\/([A-HJ-NP-Z2-9]{6})\/?$/.exec(location.pathname);
    const q = new URLSearchParams(location.search);
    return (m ? m[1] : (q.get("c") || q.get("h") || "")).trim().toUpperCase();
  }

  /* A phone or computer where Michael unlocked the builder. His own opens of a house page are not counted. */
  const MINE = "sl-michael-device";
  const markMine = () => { try { localStorage.setItem(MINE, "1"); } catch (e) {} };
  const isMine = () => { try { return localStorage.getItem(MINE) === "1"; } catch (e) { return false; } };

  /* The postcard's words. Michael can change them per house (pc_line, pc_note); these are the defaults. */
  function postcardLine(r) {
    const fsbo = (r.type || "").toLowerCase() === "fsbo";
    const full = !!(r.price_verdict || r.product_verdict || r.marketing_verdict);
    return fsbo
      ? (full ? "Selling it yourself? I pulled what's actually selling nearby so you can see where your home stands."
              : "Selling it yourself? I can show you what's actually selling nearby, and where your home stands.")
      : (full ? "Your listing ended without a sale. I looked into why, and what would change it."
              : "Your listing ended without a sale. I'd like to show you why, and what would change it.");
  }

  const getKey = () => { try { return sessionStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const setKey = k => { try { k ? sessionStorage.setItem(KEY, k) : sessionStorage.removeItem(KEY); } catch (e) {} };

  /* All calls to /api/second-look/*. The preview build swaps in a pretend server (demo.js). */
  async function api(name, opts) {
    opts = opts || {};
    if (window.SL_DEMO) return window.SL_DEMO(name, opts);
    const init = { method: opts.method || (opts.body ? "POST" : "GET"), headers: {} };
    if (opts.auth) init.headers["x-builder-key"] = getKey();
    if (opts.body) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    let res, data;
    try {
      res = await fetch("/api/second-look/" + name + (opts.query || ""), init);
      data = await res.json().catch(() => ({}));
    } catch (e) {
      return { ok: false, status: 0, error: "offline" };
    }
    data.status = res.status;
    if (!res.ok) data.ok = false;
    return data;
  }

  return { num, money, perFt, esc, pageUrl, pagePath, hangerPath, postcardPath, postcardLine, markMine, isMine, codeFromLocation, getKey, setKey, api };
})();
