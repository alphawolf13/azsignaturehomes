/* A Second Look: look up an address in public property records (RentCast).
   POST { address: "1234 W Example Rd, Glendale, AZ 85308" }   header x-builder-key
   Answers with the home's facts only. Owner names, sale history and tax data are never passed on. */

const L = require("./_lib");

const RENTCAST = "https://api.rentcast.io/v1/properties";

function lotText(sqft) {
  const n = Number(sqft);
  if (!n) return "";
  if (n >= 10890) return (n / 43560).toFixed(2).replace(/0$/, "") + " acre lot";
  return Math.round(n).toLocaleString("en-US") + " sq ft lot";
}

module.exports = async function handler(req, res) {
  if (!L.onlyMethod(req, res, "POST")) return;
  if (!(await L.authed(req, res))) return;

  const key = process.env.RENTCAST_API_KEY;
  if (!key) return res.status(500).json({ ok: false, error: "not-configured" });

  const address = L.clean(L.body(req).address, 200);
  if (address.length < 8) return res.status(400).json({ ok: false, error: "address" });

  let data;
  try {
    const r = await fetch(RENTCAST + "?address=" + encodeURIComponent(address), {
      headers: { "X-Api-Key": key, Accept: "application/json" }
    });
    if (r.status === 404) return res.status(200).json({ ok: true, found: false });
    if (r.status === 401 || r.status === 403) return res.status(502).json({ ok: false, error: "data-key" });
    if (r.status === 429) return res.status(502).json({ ok: false, error: "data-limit" });
    if (!r.ok) return res.status(502).json({ ok: false, error: "data-" + r.status });
    data = await r.json();
  } catch (e) {
    return res.status(502).json({ ok: false, error: "data-unreachable" });
  }

  const p = Array.isArray(data) ? data[0] : data;
  if (!p || !p.addressLine1) return res.status(200).json({ ok: true, found: false });

  const street = [p.addressLine1, p.addressLine2].filter(Boolean).join(" ");
  const cityZip = [p.city, [p.state, p.zipCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const facts = {
    street: L.clean(street, 120),
    city_zip: L.clean(cityZip, 80),
    beds: p.bedrooms != null ? String(p.bedrooms) : "",
    baths: p.bathrooms != null ? String(p.bathrooms) : "",
    sqft: p.squareFootage != null ? String(Math.round(p.squareFootage)) : "",
    year_built: p.yearBuilt != null ? String(p.yearBuilt) : "",
    lot: lotText(p.lotSize),
    property_type: L.clean(p.propertyType, 40),
    facts_source: "Public records"
  };
  /* Where the home sits, for the map and Street View on its page. */
  if (isFinite(p.latitude) && isFinite(p.longitude) && p.latitude && p.longitude) {
    facts.lat = Number(p.latitude).toFixed(6);
    facts.lng = Number(p.longitude).toFixed(6);
  }
  return res.status(200).json({ ok: true, found: true, facts: facts });
};
