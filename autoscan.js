/* AutoScan shared data layer — real data from data.gov.il (Ministry of Transport vehicle registry) */
(function () {
  const RESOURCE_ID = '053cea08-09bc-40ec-8f7a-156f0677aff3';
  const API = 'https://data.gov.il/api/3/action/datastore_search';
  const KEY_ACTIVE = 'autoscan_active_plate';
  const KEY_HISTORY = 'autoscan_history';
  const KEY_PHOTO = 'autoscan_photo';

  const A = {};

  /* ---------- helpers ---------- */
  A.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  A.digits = s => String(s || '').replace(/\D/g, '');
  A.formatPlate = s => {
    const d = A.digits(s).slice(0, 8);
    if (d.length === 8) return d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5);
    if (d.length === 7) return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
    return d;
  };
  A.isValidPlate = s => { const l = A.digits(s).length; return l === 7 || l === 8; };

  /* ---------- storage ---------- */
  A.getActive = () => { try { return localStorage.getItem(KEY_ACTIVE) || ''; } catch (e) { return ''; } };
  A.setActive = p => { try { localStorage.setItem(KEY_ACTIVE, p); } catch (e) {} };
  A.getHistory = () => { try { const r = localStorage.getItem(KEY_HISTORY); const a = r ? JSON.parse(r) : []; return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  A.saveHistory = list => { try { localStorage.setItem(KEY_HISTORY, JSON.stringify(list)); } catch (e) {} };
  A.addHistory = v => {
    const list = A.getHistory().filter(x => x.plate !== v.plate);
    list.unshift({ plate: v.plate, make: v.make, model: v.model, year: v.year, color: v.color, scanDate: A.fmtDate(new Date()) });
    A.saveHistory(list.slice(0, 100));
  };
  A.clearAll = () => {
    try { localStorage.removeItem(KEY_HISTORY); localStorage.removeItem(KEY_ACTIVE); sessionStorage.removeItem(KEY_PHOTO); } catch (e) {}
  };
  A.savePhoto = d => { try { sessionStorage.setItem(KEY_PHOTO, d); } catch (e) {} };
  A.getPhoto = () => { try { return sessionStorage.getItem(KEY_PHOTO) || ''; } catch (e) { return ''; } };
  A.clearPhoto = () => { try { sessionStorage.removeItem(KEY_PHOTO); } catch (e) {} };

  A.currentPlate = () => {
    const q = new URLSearchParams(location.search).get('plate');
    if (q && A.isValidPlate(q)) { const f = A.formatPlate(q); A.setActive(f); return f; }
    const a = A.getActive();
    return a && A.isValidPlate(a) ? A.formatPlate(a) : '';
  };

  /* ---------- dates ---------- */
  A.parseDate = s => {
    if (!s) return null;
    let m = String(s).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = String(s).match(/^(\d{4})-(\d{1,2})$/);
    if (m) return new Date(+m[1], +m[2] - 1, 1);
    return null;
  };
  const p2 = n => String(n).padStart(2, '0');
  A.fmtDate = d => d ? p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear() : '—';
  A.fmtMonth = d => d ? p2(d.getMonth() + 1) + '.' + d.getFullYear() : '—';
  A.daysLeft = d => {
    if (!d) return null;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  };
  A.licenseStatus = d => {
    const n = A.daysLeft(d);
    if (n === null) return { key: 'unknown', days: null };
    if (n < 0) return { key: 'expired', days: n };
    if (n <= 30) return { key: 'expiring', days: n };
    return { key: 'valid', days: n };
  };

  /* ---------- data lookup ---------- */
  async function getJSON(url, ms) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(url, { signal: c.signal, headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('http ' + r.status);
      const j = await r.json();
      if (j && j.success === false) throw new Error('api error');
      return j;
    } finally { clearTimeout(t); }
  }
  const clean = v => (v == null ? '' : String(v).trim());
  A.mapRecord = (r, plate) => ({
    plate,
    make: clean(r.tozeret_nm),
    model: clean(r.kinuy_mishari) || clean(r.degem_nm),
    modelCode: clean(r.degem_nm),
    trim: clean(r.ramat_gimur),
    year: clean(r.shnat_yitzur),
    color: clean(r.tzeva_rechev),
    engine: clean(r.degem_manoa),
    fuel: clean(r.sug_delek_nm),
    ownership: clean(r.baalut),
    firstOnRoad: A.parseDate(clean(r.moed_aliya_lakvish)),
    tokef: A.parseDate(clean(r.tokef_dt)),
    lastTest: A.parseDate(clean(r.mivchan_acharon_dt))
  });
  A.lookup = async function (plate) {
    const d = A.digits(plate);
    const ck = 'autoscan_rec_' + d;
    try { const c = sessionStorage.getItem(ck); if (c) return JSON.parse(c, (k, v) => (/^(firstOnRoad|tokef|lastTest)$/.test(k) && v ? new Date(v) : v)); } catch (e) {}
    const direct = API + '?resource_id=' + RESOURCE_ID + '&filters=' + encodeURIComponent(JSON.stringify({ mispar_rechev: Number(d) })) + '&limit=1';
    let data;
    try { data = await getJSON(direct, 8000); }
    catch (e) { data = await getJSON('/api/vehicle?plate=' + d, 12000); } // server-side fallback (CORS / network)
    const rec = data && data.result && data.result.records && data.result.records[0];
    const out = rec ? { found: true, vehicle: A.mapRecord(rec, A.formatPlate(d)) } : { found: false };
    try { sessionStorage.setItem(ck, JSON.stringify(out)); } catch (e) {}
    return out;
  };


  /* ---------- illustrative model photo (Wikimedia Commons) ---------- */
  const MAKES = { 'מרצדס':'Mercedes-Benz','טויוטה':'Toyota','יונדאי':'Hyundai','קיה':'Kia','מאזדה':'Mazda','סקודה':'Skoda','פולקסווגן':'Volkswagen','פולקסוואגן':'Volkswagen','סיאט':'SEAT','קופרה':'Cupra','אאודי':'Audi','ב.מ.וו':'BMW','במוו':'BMW','bmw':'BMW','ניסאן':'Nissan','הונדה':'Honda','סוזוקי':'Suzuki','מיצובישי':'Mitsubishi','סובארו':'Subaru','שברולט':'Chevrolet','פורד':'Ford','אופל':'Opel','פיג\'ו':'Peugeot','סיטרואן':'Citroen','רנו':'Renault','דאצ\'יה':'Dacia','פיאט':'Fiat','וולוו':'Volvo','לקסוס':'Lexus','טסלה':'Tesla','מיני':'Mini','ג\'יפ':'Jeep','לנד רובר':'Land Rover','פורשה':'Porsche','ג\'נסיס':'Genesis','אלפא רומאו':'Alfa Romeo','אם ג\'י':'MG','mg':'MG','בי וי די':'BYD','byd':'BYD','צ\'רי':'Chery','ג\'ילי':'Geely','סאנגיונג':'SsangYong','איסוזו':'Isuzu','מקסוס':'Maxus','אינפיניטי':'Infiniti','דודג\'':'Dodge','קרייזלר':'Chrysler','קדילק':'Cadillac','ג\'אגואר':'Jaguar','סמארט':'Smart','לינק':'Lynk' };
  const BAD = /interior|engine|dashboard|cockpit|seat|steering|wheel|logo|badge|emblem|trunk|console|headlight|taillight|rear lamp|diagram|drawing|brochure|ambulance|police|taxi|racing|crash|wreck|burn|damage/i;
  A.makeEn = heb => {
    const s = String(heb || '').toLowerCase().replace(/[׳’]/g, "'");
    for (const k of Object.keys(MAKES)) if (s.indexOf(k.toLowerCase()) === 0 || s.indexOf(' ' + k.toLowerCase()) > -1) return MAKES[k];
    return '';
  };
  function modelWords(model) {
    const t = String(model || '').replace(/[()]/g, ' ').split(/\s+/).filter(Boolean);
    const out = [];
    for (const w of t) { if (out.length && /^\d{3,}$/.test(w)) break; out.push(w); if (out.length === 2) break; }
    return out;
  }
  /* ---- colour verification: registry colour (Hebrew) vs. the photo's dominant colour ---- */
  A.colorGroup = heb => {
    const s = String(heb || '');
    if (/שחור/.test(s)) return 'black';
    if (/לבן|שנהב/.test(s)) return 'white';
    if (/אפור|כסוף|כסף|טיטניום|גרפיט|פלדה|מטל/.test(s)) return 'gray';
    if (/כחול|תכלת|טורקיז/.test(s)) return 'blue';
    if (/אדום|בורדו|ורוד/.test(s)) return 'red';
    if (/צהוב|זהב/.test(s)) return 'yellow';
    if (/כתום/.test(s)) return 'orange';
    if (/ירוק|זית/.test(s)) return 'green';
    if (/חום|בז|ברונזה|קפה/.test(s)) return 'brown';
    return null;
  };
  const COLOR_EN = { black: 'black', white: 'white', gray: 'silver', blue: 'blue', red: 'red', yellow: 'yellow', orange: 'orange', green: 'green', brown: 'brown' };
  // rgba: flat Uint8 array. Returns share of pixels per colour category.
  A.colorShares = rgba => {
    const c = { black: 0, white: 0, gray: 0, red: 0, orange: 0, yellow: 0, green: 0, blue: 0, brown: 0, other: 0 };
    let n = 0;
    for (let k = 0; k < rgba.length; k += 4) {
      const r = rgba[k] / 255, g = rgba[k + 1] / 255, b = rgba[k + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      n++;
      if (l < 0.16 || (l < 0.3 && s < 0.25)) { c.black++; continue; }
      if (l > 0.82 && s < 0.25) { c.white++; continue; }
      if (s < 0.2) { c.gray++; continue; }
      let h = 0;
      if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
      if (h < 15 || h >= 340) c.red++;
      else if (h < 40) { if (l < 0.4) c.brown++; else c.orange++; }
      else if (h < 70) c.yellow++;
      else if (h < 170) c.green++;
      else if (h < 260) c.blue++;
      else c.other++;
    }
    if (n) for (const k in c) c[k] /= n;
    return c;
  };
  const NEED = { black: 0.45, white: 0.35, gray: 0.30, red: 0.2, orange: 0.2, yellow: 0.2, green: 0.2, blue: 0.2, brown: 0.2 };
  A.colorScore = (shares, group) => {
    if (!group) return 1;
    let v = shares[group] || 0;
    if (group === 'brown') v += (shares.orange || 0) * 0.5;
    if (group === 'black' && ((shares.red || 0) + (shares.yellow || 0) + (shares.blue || 0) + (shares.green || 0) + (shares.orange || 0)) > 0.25) return 0;
    return v / NEED[group];
  };
  function analyze(url, group) {
    return new Promise((resolve, reject) => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      const t = setTimeout(() => reject(new Error('timeout')), 9000);
      im.onload = () => {
        clearTimeout(t);
        try {
          const w = 64, h = 36, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          const sx = im.naturalWidth * 0.2, sy = im.naturalHeight * 0.3;
          cx.drawImage(im, sx, sy, im.naturalWidth * 0.6, im.naturalHeight * 0.5, 0, 0, w, h);
          resolve(A.colorScore(A.colorShares(cx.getImageData(0, 0, w, h).data), group));
        } catch (e) { reject(e); }
      };
      im.onerror = () => { clearTimeout(t); reject(new Error('load')); };
      im.src = url;
    });
  }
  const BAD2 = /concept|prototype|motor ?show|auto ?show|salon|expo|exhibit|iaa|geneva|frankfurt|paris|tokyo|detroit|museum|model car|toy|scale|lego|tuning|wrap|camouflage|spy/i;
  async function commons(q) {
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=25&gsrsearch=' +
      encodeURIComponent(q + ' filetype:bitmap') + '&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=640';
    const j = await getJSON(url, 8000);
    const pages = j && j.query && j.query.pages ? Object.values(j.query.pages) : [];
    pages.sort((a, b) => (a.index || 0) - (b.index || 0));
    const out = [];
    const strip = s => String(s || '').replace(/<[^>]*>/g, '').trim();
    for (const p of pages) {
      const i = p.imageinfo && p.imageinfo[0];
      if (!i || i.mime !== 'image/jpeg' || !i.thumburl || (i.width || 0) < 800) continue;
      if (BAD.test(p.title || '') || BAD2.test(p.title || '')) continue;
      const md = i.extmetadata || {};
      if (BAD2.test(strip(md.ImageDescription && md.ImageDescription.value))) continue;
      out.push({ url: i.thumburl, author: strip(md.Artist && md.Artist.value).slice(0, 60), license: strip(md.LicenseShortName && md.LicenseShortName.value) });
    }
    return out;
  }
  A.findImage = async function (v) {
    const make = A.makeEn(v.make);
    const words = modelWords(v.model);
    if (!make || !words.length) return null;
    const group = A.colorGroup(v.color);
    const key = 'autoscan_img2_' + make + '_' + words.join('_') + '_' + (group || 'any');
    try { const c = localStorage.getItem(key); if (c !== null) return c ? JSON.parse(c) : null; } catch (e) {}
    const base = make + ' ' + words.join(' ');
    let pool = [];
    try {
      const qs = group ? [base + ' ' + COLOR_EN[group], base] : [base];
      for (const q of qs) pool = pool.concat(await commons(q));
      if (!pool.length && words.length > 1) pool = await commons(make + ' ' + words[0]);
    } catch (e) { return null; } // network problem: don't cache
    const seen = new Set(); pool = pool.filter(x => !seen.has(x.url) && seen.add(x.url)).slice(0, 8);
    let best = null, fatal = false;
    for (const cand of pool) {
      try {
        const sc = await analyze(cand.url, group);
        if (sc >= 1) { best = cand; break; }
      } catch (e) { if (!/load|timeout/.test(e.message)) { fatal = true; break; } }
    }
    if (fatal) return null; // cannot verify colour (canvas blocked): show nothing rather than a wrong colour
    try { localStorage.setItem(key, best ? JSON.stringify(best) : ''); } catch (e) {}
    return best;
  };


  /* ---------- importer new-car price list (Ministry of Transport open data) ---------- */
  const R_PRICES = '39f455bf-6db0-4926-859d-017f34eacbcb';
  async function ckan(resource, p) {
    const qs = new URLSearchParams({ resource_id: resource, limit: String(p.limit || 50) });
    if (p.q) qs.set('q', p.q);
    if (p.filters) qs.set('filters', JSON.stringify(p.filters));
    if (p.sort) qs.set('sort', p.sort);
    let data;
    try { data = await getJSON(API + '?' + qs.toString(), 8000); }
    catch (e) { data = await getJSON('/api/ckan?' + qs.toString(), 12000); }
    return (data && data.result && data.result.records) || [];
  }
  A.findPrices = async function (v) {
    const ck = 'autoscan_price_' + A.digits(v.plate);
    try { const c = sessionStorage.getItem(ck); if (c) return JSON.parse(c); } catch (e) {}
    const year = Number(v.year) || null;
    const words = String(v.model || '').split(/\s+/).filter(Boolean);
    const first = words[0] || '';
    let rows = [], tier = 0;
    if (v.modelCode && year) { rows = await ckan(R_PRICES, { filters: { degem_nm: v.modelCode, shnat_yitzur: year }, limit: 50 }); tier = 1; }
    if (!rows.length && first && year) { rows = await ckan(R_PRICES, { q: first, filters: { shnat_yitzur: year }, limit: 100 }); tier = 2; }
    if (!rows.length && first) { rows = await ckan(R_PRICES, { q: first, sort: 'shnat_yitzur desc', limit: 100 }); tier = 3; }
    if (tier > 1 && rows.length) {
      const mh = String(v.make || '').split(/\s+/)[0].toLowerCase();
      const me = (A.makeEn(v.make) || '').split(/[\s-]+/)[0].toLowerCase();
      const byMake = rows.filter(r => { const t = String(r.tozeret_nm || '').toLowerCase(); return (mh && t.indexOf(mh) > -1) || (me && t.indexOf(me) > -1); });
      if (byMake.length) rows = byMake;
      if (tier === 3) { const top = Math.max.apply(null, rows.map(r => Number(r.shnat_yitzur) || 0)); rows = rows.filter(r => (Number(r.shnat_yitzur) || 0) === top); }
      const ws = words.filter(w => w.length >= 3).map(w => w.toLowerCase());
      const score = r => { const t = (String(r.kinuy_mishari || '') + ' ' + String(r.degem_nm || '')).toLowerCase(); return ws.filter(w => t.indexOf(w) > -1).length; };
      const best = Math.max.apply(null, rows.map(score));
      if (best > 0) rows = rows.filter(r => score(r) === best);
    }
    const seen = new Set();
    const out = rows.map(r => ({ importer: clean(r.shem_yevuan), trim: clean(r.degem_nm), name: clean(r.kinuy_mishari), year: clean(r.shnat_yitzur), price: Number(r.mehir) }))
      .filter(r => r.price > 0)
      .filter(r => { const k = r.trim + '|' + r.price + '|' + r.year; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => a.price - b.price).slice(0, 8);
    const res = { rows: out, tier: out.length ? tier : 0 };
    try { sessionStorage.setItem(ck, JSON.stringify(res)); } catch (e) {}
    return res;
  };

  /* ---------- open recalls (dataset lists only vehicles whose recall was NOT yet performed) ---------- */
  A.findRecalls = async function (plate) {
    const d = A.digits(plate), ck = 'autoscan_recall_' + d;
    try { const c = sessionStorage.getItem(ck); if (c) return JSON.parse(c); } catch (e) {}
    const rows = await ckan('36bf1404-0be4-49d2-82dc-2f1ead4a8b93', { filters: { MISPAR_RECHEV: Number(d) }, limit: 50 });
    const out = rows.map(r => ({ id: clean(r.RECALL_ID), type: clean(r.SUG_RECALL), category: clean(r.SUG_TAKALA), desc: clean(r.TEUR_TAKALA), opened: clean(r.TAARICH_PTICHA) }));
    try { sessionStorage.setItem(ck, JSON.stringify(out)); } catch (e) {}
    return out;
  };
  A.fmtPrice = n => '₪' + Math.round(n).toLocaleString('he-IL');

  /* ---------- page state helper (loading / not found / error) ---------- */
  A.run = async function (render) {
    const st = document.getElementById('pageState');
    const content = document.getElementById('pageContent');
    function show(icon, title, text, opts) {
      opts = opts || {};
      content.hidden = true; st.hidden = false;
      st.innerHTML =
        '<span class="w-14 h-14 rounded-full bg-light-surface-container text-light-secondary flex items-center justify-center"><span class="material-symbols-outlined text-[30px]" aria-hidden="true">' + icon + '</span></span>' +
        '<div class="flex flex-col gap-gutter-xs"><h2 class="font-title text-title-md text-light-primary">' + A.esc(title) + '</h2>' +
        (text ? '<p class="font-body text-body-md text-light-on-surface-variant text-pretty">' + A.esc(text) + '</p>' : '') + '</div>' +
        (opts.retry ? '<button id="retryBtn" type="button" class="px-gutter-lg py-gutter-sm rounded-md bg-light-primary text-light-on-primary font-label text-label-lg">נסו שוב</button>' : '') +
        (opts.back ? '<a href="' + opts.back + '" class="px-gutter-lg py-gutter-sm rounded-md bg-light-primary text-light-on-primary font-label text-label-lg">' + A.esc(opts.backText) + '</a>' : '');
      const rb = document.getElementById('retryBtn');
      if (rb) rb.addEventListener('click', () => A.run(render));
    }
    const plate = A.currentPlate();
    if (!plate) { show('search', 'לא נבחר רכב', 'סרקו רכב או הזינו מספר רישוי כדי לראות פרטים.', { back: 'scan.html', backText: 'סריקת רכב' }); return; }
    show('hourglass_top', 'טוענים נתוני רכב…', '');
    try {
      const r = await A.lookup(plate);
      if (!r.found) { show('search_off', 'הרכב לא נמצא במאגר', 'המאגר כולל רכבים פרטיים משנת 1996 ורכבים מסחריים עד 3.5 טון משנת 1998. בדקו שהמספר נכון.', { back: 'confirm.html?plate=' + encodeURIComponent(plate), backText: 'עריכת המספר' }); return; }
      st.hidden = true; content.hidden = false;
      render(r.vehicle, plate);
    } catch (e) {
      show('cloud_off', 'לא הצלחנו לטעון את הנתונים', 'בדקו את החיבור לאינטרנט ונסו שוב.', { retry: true });
    }
  };

  /* keep the plate on in-app tab links */
  document.addEventListener('DOMContentLoaded', () => {
    const p = A.currentPlate();
    if (!p) return;
    document.querySelectorAll('a[href]').forEach(a => {
      const h = a.getAttribute('href');
      if (/^(vehicle|vehicle-history|checks)\.html$/.test(h)) a.setAttribute('href', h + '?plate=' + encodeURIComponent(p));
    });
  });

  window.AutoScan = A;
})();
