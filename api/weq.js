import { computeWEQ } from "./_weq.js";

// GET /api/weq            -> WEQ20 index, sectors, holdings (cached 30 min at the edge)
// GET /api/weq?extra=A,B  -> also returns stats for up to 15 extra tickers (watchlists)
export default async function handler(req, res) {
  try {
    const extra = String(req.query.extra || "")
      .split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z.\-]{1,10}$/.test(s)).slice(0, 15);
    const data = await computeWEQ({ extra });
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=86400");
    return res.status(200).json(data);
  } catch (e) {
    return res.status(502).json({ error: e?.message || "Upstream error" });
  }
}
