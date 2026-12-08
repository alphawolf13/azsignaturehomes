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
  SHOWCASE: []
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

  /* The code in the address: /second-look/K7QM3X, or ?c=K7QM3X */
  function codeFromLocation() {
    const m = /\/second-look\/([A-HJ-NP-Z2-9]{6})\/?$/.exec(location.pathname);
    const q = new URLSearchParams(location.search);
    return (m ? m[1] : (q.get("c") || q.get("h") || "")).trim().toUpperCase();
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

  return { num, money, perFt, esc, pageUrl, pagePath, hangerPath, codeFromLocation, getKey, setKey, api };
})();
