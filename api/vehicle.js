// Vercel serverless proxy for the data.gov.il vehicle registry (fallback when the browser can't reach it directly).
const RESOURCE_ID = '053cea08-09bc-40ec-8f7a-156f0677aff3';

module.exports = async (req, res) => {
  const plate = String((req.query && req.query.plate) || '').replace(/\D/g, '');
  if (plate.length < 7 || plate.length > 8) {
    res.status(400).json({ success: false, error: 'invalid plate' });
    return;
  }
  const url = 'https://data.gov.il/api/3/action/datastore_search?resource_id=' + RESOURCE_ID +
    '&filters=' + encodeURIComponent(JSON.stringify({ mispar_rechev: Number(plate) })) + '&limit=1';
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; AutoScan/1.0)' } });
    if (!r.ok) { res.status(502).json({ success: false, error: 'upstream ' + r.status }); return; }
    const data = await r.json();
    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ success: false, error: 'upstream unreachable' });
  }
};
