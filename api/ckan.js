// Vercel proxy for whitelisted data.gov.il datastore queries (fallback when the browser can't reach data.gov.il).
const ALLOWED = new Set([
  '053cea08-09bc-40ec-8f7a-156f0677aff3', // vehicle registry
  '39f455bf-6db0-4926-859d-017f34eacbcb', // importer new-car price lists
  '36bf1404-0be4-49d2-82dc-2f1ead4a8b93'  // vehicles with open (not performed) recalls
]);

module.exports = async (req, res) => {
  const q = req.query || {};
  if (!ALLOWED.has(q.resource_id)) { res.status(400).json({ success: false, error: 'resource not allowed' }); return; }
  const p = new URLSearchParams({ resource_id: q.resource_id, limit: String(Math.min(Number(q.limit) || 50, 100)) });
  if (q.q) p.set('q', String(q.q).slice(0, 80));
  if (q.filters) { try { JSON.parse(q.filters); p.set('filters', q.filters); } catch (e) { res.status(400).json({ success: false, error: 'bad filters' }); return; } }
  if (q.sort && /^[a-z_]+( (asc|desc))?$/i.test(q.sort)) p.set('sort', q.sort);
  try {
    const r = await fetch('https://data.gov.il/api/3/action/datastore_search?' + p.toString(), { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; AutoScan/1.0)' } });
    if (!r.ok) { res.status(502).json({ success: false, error: 'upstream ' + r.status }); return; }
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json(await r.json());
  } catch (e) { res.status(502).json({ success: false, error: 'upstream unreachable' }); }
};
