/* A Second Look: lead relay for the house pages.
   Same protection as /api/lead: a lead only reaches GHL when Cloudflare Turnstile confirms a
   person sent it, and the webhook URL lives only in Vercel's environment (GHL_SECOND_LOOK_WEBHOOK).
   The house address is read from the saved record by its code, so a lead always arrives tied
   to the right house, whatever the browser sends. */

const L = require("./_lib");

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const HOSTS = ["azsignaturehomes.com", "www.azsignaturehomes.com"];

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "POST")) return;

  const secret = process.env.TURNSTILE_SECRET;
  const hook = process.env.GHL_SECOND_LOOK_WEBHOOK;
  if (!secret || !hook) return res.status(500).json({ ok: false, error: "not-configured" });

  const b = L.body(req);
  /* Hidden trap field: a person never fills it. Answer as if it worked so the bot learns nothing. */
  if (b.company) return res.status(200).json({ ok: true });

  const token = L.clean(b["cf-turnstile-response"], 2048);
  if (!token) return res.status(400).json({ ok: false, error: "no-check" });

  const ip = L.clean(String(req.headers["x-forwarded-for"] || "").split(",")[0], 64);
  let check;
  try {
    const r = await fetch(VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret: secret, response: token, remoteip: ip })
    });
    check = await r.json();
  } catch (e) {
    return res.status(502).json({ ok: false, error: "check-unreachable" });
  }
  if (!check.success || (check.hostname && HOSTS.indexOf(check.hostname) === -1)) {
    return res.status(403).json({ ok: false, error: "check-failed" });
  }

  /* Full name: the last word is the last name, everything before it is the first name. */
  const name = L.clean(b.name, 120);
  const parts = name.split(" ").filter(Boolean);
  const lastName = parts.length > 1 ? parts.pop() : "";
  const firstName = parts.join(" ");
  const phone = L.clean(b.phone, 40);
  const email = L.clean(b.email, 200);
  if (!firstName || phone.replace(/\D/g, "").length < 10) return res.status(400).json({ ok: false, error: "invalid" });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: "invalid" });
  if (!b.consent) return res.status(400).json({ ok: false, error: "consent" });

  const code = String(b.popby_code || "").toUpperCase();
  let rec = null;
  try { rec = await L.getRecord(code); } catch (e) { rec = null; }

  const lead = {
    firstName: firstName,
    lastName: lastName,
    phone: phone,
    email: email,
    bestTime: L.clean(b.best_time, 40),
    consent: "yes",
    source: "A Second Look",
    popbyCode: L.CODE_RE.test(code) ? code : "",
    popbyType: rec ? rec.type : "",
    propertyAddress: rec ? [rec.street, rec.city_zip].filter(Boolean).join(", ") : "",
    pageUrl: L.clean(b.pageUrl, 300)
  };

  try {
    const g = await fetch(hook, { method: "POST", body: new URLSearchParams(lead) });
    if (!g.ok) return res.status(502).json({ ok: false, error: "crm-" + g.status });
  } catch (e) {
    return res.status(502).json({ ok: false, error: "crm-unreachable" });
  }
  return res.status(200).json({ ok: true });
};
