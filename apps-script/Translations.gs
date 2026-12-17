/**
 * Grace Prayers — other Bible translations, fetched on demand and shown inside the app.
 *
 *  WEB  stored in the Sheet (public domain)                       — always on
 *  KJV, BSB, ASV, BBE, DARBY, OEB  from bible-api.com (public domain, no key)
 *  ESV  from api.esv.org (Crossway)       — on when Script Property ESV_API_KEY is set
 *  NLT, NIV, MSG  from API.Bible          — on when Script Property APIBIBLE_KEY is set
 *
 * Keys live in Project Settings → Script Properties, never in the Sheet or the page.
 * Only passages that appear in the app can be fetched, and results are cached for 6 hours.
 * Which translations show (and in what order) is the TranslationSwitch setting.
 */

const TRANSLATIONS = {
  WEB:   { name: 'World English Bible', source: 'stored', notice: 'World English Bible (WEB). Public domain.' },
  KJV:   { name: 'King James Version', source: 'bibleapi', id: 'kjv', notice: 'King James Version (KJV). Public domain.' },
  BSB:   { name: 'Berean Standard Bible', source: 'bibleapi', id: 'bsb', notice: 'Berean Standard Bible (BSB), dedicated to the public domain by the Berean Bible Translation Committee.' },
  ASV:   { name: 'American Standard Version', source: 'bibleapi', id: 'asv', notice: 'American Standard Version (ASV). Public domain.' },
  BBE:   { name: 'Bible in Basic English', source: 'bibleapi', id: 'bbe', notice: 'Bible in Basic English (BBE). Public domain.' },
  DARBY: { name: 'Darby Bible', source: 'bibleapi', id: 'darby', notice: 'Darby Bible. Public domain.' },
  OEB:   { name: 'Open English Bible', source: 'bibleapi', id: 'oeb-us', notice: 'Open English Bible (OEB), US Edition. Public domain.' },
  ESV:   { name: 'English Standard Version', source: 'esv', key: 'ESV_API_KEY',
           notice: 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), copyright © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved.',
           link: 'https://www.esv.org' },
  NLT:   { name: 'New Living Translation', source: 'apibible', key: 'APIBIBLE_KEY', abbr: 'NLT',
           notice: 'Scripture quotations are taken from the Holy Bible, New Living Translation, copyright © 1996, 2004, 2015 by Tyndale House Foundation. Used by permission of Tyndale House Publishers, Carol Stream, Illinois 60188. All rights reserved.' },
  NIV:   { name: 'New International Version', source: 'apibible', key: 'APIBIBLE_KEY', abbr: 'NIV',
           notice: 'Scripture quotations taken from The Holy Bible, New International Version® NIV®. Copyright © 1973, 1978, 1984, 2011 by Biblica, Inc.™ Used by permission. All rights reserved worldwide.' },
  MSG:   { name: 'The Message', source: 'apibible', key: 'APIBIBLE_KEY', abbr: 'MSG',
           notice: 'Scripture quotations from The Message. Copyright © 1993, 2002, 2018 by Eugene H. Peterson. Used by permission of NavPress. All rights reserved. Represented by Tyndale House Publishers.' }
};
const DEFAULT_TRANSLATION_SWITCH = 'WEB, KJV, BSB, NIV, NLT, MSG, ESV';

/** Translations the page may offer, in the leader's order, skipping any whose key is missing. */
function availableTranslations_() {
  const s = getSettings_();
  const raw = s.TranslationSwitch === undefined ? DEFAULT_TRANSLATION_SWITCH : String(s.TranslationSwitch || '');
  const props = PropertiesService.getScriptProperties();
  const seen = {};
  const list = raw.split(/[,\s]+/).map(x => x.trim().toUpperCase()).filter(c => {
    const t = TRANSLATIONS[c];
    if (!t || seen[c]) return false;
    if (t.key && !props.getProperty(t.key)) return false;
    return (seen[c] = true);
  });
  if (list.indexOf('WEB') < 0) list.unshift('WEB');
  return list.map(c => ({ code: c, name: TRANSLATIONS[c].name, notice: TRANSLATIONS[c].notice, link: TRANSLATIONS[c].link || '', licensed: !!TRANSLATIONS[c].key }));
}

/** Called from the page: verse text for up to 40 app references in one translation. */
function getVerses(refs, code) {
  code = String(code || '').toUpperCase();
  const t = TRANSLATIONS[code];
  if (!t || code === 'WEB') throw new Error('That translation isn’t available.');
  if (!availableTranslations_().some(x => x.code === code)) throw new Error('That translation isn’t turned on.');
  const allowed = appReferences_();
  refs = (refs || []).map(String).filter(r => allowed[r]).slice(0, 40);

  const store = t.source === 'bibleapi' ? verseStore_(code) : null;   // public domain: kept permanently
  const cache = CacheService.getScriptCache();
  const keyOf = r => 'tr_' + code + '_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, r));
  const hits = cache.getAll(refs.map(keyOf));
  const texts = {}, missing = [];
  refs.forEach(r => { const h = (store && store.map[r]) || hits[keyOf(r)]; if (h) texts[r] = h; else missing.push(r); });

  const errors = [];
  if (missing.length) {
    let fetched = {};
    try { fetched = fetchPassages_(code, missing); } catch (e) { errors.push(String(e.message || e)); }
    const put = {};
    Object.keys(fetched).forEach(r => { if (fetched[r]) { texts[r] = fetched[r]; put[keyOf(r)] = fetched[r]; } });
    if (Object.keys(put).length) { try { cache.putAll(put, 21600); } catch (e) { /* best effort */ } }
    if (store) store.add(Object.keys(fetched).filter(r => fetched[r]).map(r => [r, fetched[r]]));
    missing.filter(r => !texts[r]).forEach(r => errors.push(r));
  }
  return { code: code, name: t.name, notice: (t.source === 'apibible' && apiBibleCopyright_(t.abbr)) || t.notice, link: t.link || '', texts: texts, errors: errors };
}

/** Owner test: run from the editor to approve the new permission and check each translation. */
function testTranslations() {
  const ref = 'Psalm 56:3';
  availableTranslations_().filter(t => t.code !== 'WEB').forEach(t => {
    try { Logger.log(t.code + ': ' + (fetchPassages_(t.code, [ref])[ref] || '(no text)')); }
    catch (e) { Logger.log(t.code + ' failed: ' + e.message); }
  });
  ['ESV_API_KEY', 'APIBIBLE_KEY'].forEach(k => Logger.log(k + (PropertiesService.getScriptProperties().getProperty(k) ? ' is set' : ' is not set')));
}

/** Owner, optional: preload every app passage for the public-domain translations (KJV, BSB, …) so pages are instant. */
function warmTranslations() {
  const started = Date.now();
  const refs = Object.keys(appReferences_());
  availableTranslations_().filter(t => TRANSLATIONS[t.code].source === 'bibleapi').forEach(t => {
    const store = verseStore_(t.code);
    const todo = refs.filter(r => !store.map[r]);
    for (let i = 0; i < todo.length; i += 4) {
      if (Date.now() - started > 300000) break;            // stay under Apps Script's 6-minute limit
      const got = fetchPassages_(t.code, todo.slice(i, i + 4));
      store.add(Object.keys(got).filter(r => got[r]).map(r => [r, got[r]]));
      Utilities.sleep(11000);                                // about 5 requests per 10 seconds
    }
    const n = Object.keys(verseStore_(t.code).map).length;
    Logger.log(t.code + ': ' + n + ' of ' + refs.length + ' passages stored' + (n < refs.length ? ' (run warmTranslations again to continue)' : ''));
  });
}

/** Hidden "Verse Cache" tab for public-domain translations only. */
function verseStore_(code) {
  const ss = ss_();
  let sh = ss.getSheetByName('Verse Cache');
  if (!sh) {
    sh = ss.insertSheet('Verse Cache');
    sh.getRange(1, 1, 1, 4).setValues([['Translation', 'Reference', 'Text', 'Fetched']]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.hideSheet();
  }
  const map = {};
  const v = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues() : [];
  v.forEach(r => { if (r[0] === code && r[2]) map[r[1]] = String(r[2]); });
  return {
    map: map,
    add: rows => {
      rows = rows.filter(x => !map[x[0]]);
      if (!rows.length) return;
      withLock_(() => sh.getRange(sh.getLastRow() + 1, 1, rows.length, 4).setValues(rows.map(x => [code, x[0], x[1], new Date()])));
      rows.forEach(x => { map[x[0]] = x[1]; });
    }
  };
}

/* ---------- references ---------- */

function appReferences_() {
  const d = getAppData(), out = {};
  d.prayers.forEach(p => { if (p.verse) out[p.verse.reference] = 1; (p.verses || []).forEach(v => { out[v.reference] = 1; }); });
  d.identity.forEach(p => { if (p.verse) out[p.verse.reference] = 1; });
  (d.scriptures || []).forEach(x => { out[x.reference] = 1; });
  return out;
}

const BOOKS_ = [
  ['GEN', 'Genesis'], ['EXO', 'Exodus'], ['LEV', 'Leviticus'], ['NUM', 'Numbers'], ['DEU', 'Deuteronomy'], ['JOS', 'Joshua'], ['JDG', 'Judges'], ['RUT', 'Ruth'],
  ['1SA', '1 Samuel'], ['2SA', '2 Samuel'], ['1KI', '1 Kings'], ['2KI', '2 Kings'], ['1CH', '1 Chronicles'], ['2CH', '2 Chronicles'], ['EZR', 'Ezra'], ['NEH', 'Nehemiah'],
  ['EST', 'Esther'], ['JOB', 'Job'], ['PSA', 'Psalms'], ['PRO', 'Proverbs'], ['ECC', 'Ecclesiastes'], ['SNG', 'Song of Solomon'], ['ISA', 'Isaiah'], ['JER', 'Jeremiah'],
  ['LAM', 'Lamentations'], ['EZK', 'Ezekiel'], ['DAN', 'Daniel'], ['HOS', 'Hosea'], ['JOL', 'Joel'], ['AMO', 'Amos'], ['OBA', 'Obadiah'], ['JON', 'Jonah'], ['MIC', 'Micah'],
  ['NAM', 'Nahum'], ['HAB', 'Habakkuk'], ['ZEP', 'Zephaniah'], ['HAG', 'Haggai'], ['ZEC', 'Zechariah'], ['MAL', 'Malachi'], ['MAT', 'Matthew'], ['MRK', 'Mark'], ['LUK', 'Luke'],
  ['JHN', 'John'], ['ACT', 'Acts'], ['ROM', 'Romans'], ['1CO', '1 Corinthians'], ['2CO', '2 Corinthians'], ['GAL', 'Galatians'], ['EPH', 'Ephesians'], ['PHP', 'Philippians'],
  ['COL', 'Colossians'], ['1TH', '1 Thessalonians'], ['2TH', '2 Thessalonians'], ['1TI', '1 Timothy'], ['2TI', '2 Timothy'], ['TIT', 'Titus'], ['PHM', 'Philemon'], ['HEB', 'Hebrews'],
  ['JAS', 'James'], ['1PE', '1 Peter'], ['2PE', '2 Peter'], ['1JN', '1 John'], ['2JN', '2 John'], ['3JN', '3 John'], ['JUD', 'Jude'], ['REV', 'Revelation']
];
const SINGLE_CHAPTER_ = { OBA: 1, PHM: 1, '2JN': 1, '3JN': 1, JUD: 1 };

function bookCode_(name) {
  const n = String(name).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(i{1,3})\s/, m => ({ 'i ': '1 ', 'ii ': '2 ', 'iii ': '3 ' }[m]));
  const alias = { psalm: 'psalms', 'song of songs': 'song of solomon', revelations: 'revelation' }[n] || n;
  const hit = BOOKS_.filter(b => b[1].toLowerCase() === alias)[0];
  return hit ? hit[0] : '';
}

/** "1 Samuel 1:27; 2:21" → [{code,book,ch,v1,v2}], whole chapters have v1 = 0. */
function parseRef_(ref) {
  const m = String(ref).trim().match(/^((?:[1-3]|I{1,3})?\s*[A-Za-z][A-Za-z .]*?)\s+(\d.*)$/);
  if (!m) throw new Error('Can’t read reference ' + ref);
  const code = bookCode_(m[1]);
  if (!code) throw new Error('Unknown book in ' + ref);
  const book = BOOKS_.filter(b => b[0] === code)[0][1];
  return m[2].split(';').map(seg => {
    seg = seg.trim();
    let r = seg.match(/^(\d+):(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (r) return { code: code, book: book, ch: +r[1], v1: +r[2], v2: +(r[3] || r[2]) };
    r = seg.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (r && SINGLE_CHAPTER_[code]) return { code: code, book: book, ch: 1, v1: +r[1], v2: +(r[2] || r[1]) };
    if (r && !r[2]) return { code: code, book: book, ch: +r[1], v1: 0, v2: 0 };
    throw new Error('Can’t read reference ' + ref);
  });
}
function segText_(s) { return s.book + ' ' + s.ch + (s.v1 ? ':' + s.v1 + (s.v2 > s.v1 ? '-' + s.v2 : '') : ''); }
function clean_ws_(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

/* ---------- providers ---------- */

function fetchPassages_(code, refs) {
  const t = TRANSLATIONS[code];
  if (t.source === 'bibleapi') return fetchBibleApi_(t.id, refs);
  if (t.source === 'esv') return fetchEsv_(refs);
  if (t.source === 'apibible') return fetchApiBible_(t.abbr, refs);
  return {};
}

function fetchBibleApi_(id, refs) {
  const jobs = [];
  refs.forEach(r => parseRef_(r).forEach((s, i) => jobs.push({ r: r, i: i,
    url: 'https://bible-api.com/' + encodeURIComponent(segText_(s)).replace(/%20/g, '+') + '?translation=' + id, muteHttpExceptions: true })));
  // bible-api.com allows about 15 requests per 30 seconds, so one call sends at most 12; warmTranslations fills the rest.
  jobs.splice(12);
  const res = UrlFetchApp.fetchAll(jobs.map(j => ({ url: j.url, muteHttpExceptions: true })));
  const parts = {};
  res.forEach((x, k) => {
    if (x.getResponseCode() !== 200) return;
    const j = JSON.parse(x.getContentText());
    (parts[jobs[k].r] = parts[jobs[k].r] || [])[jobs[k].i] = clean_ws_(j.text);
  });
  const out = {};
  refs.forEach(r => { const p = parts[r]; if (p && p.length === parseRef_(r).length && p.every(Boolean)) out[r] = p.join(' … '); });
  return out;
}

function fetchEsv_(refs) {
  const key = PropertiesService.getScriptProperties().getProperty('ESV_API_KEY');
  if (!key) return {};
  const opts = 'include-passage-references=false&include-verse-numbers=false&include-first-verse-numbers=false&include-footnotes=false&include-footnote-body=false' +
    '&include-headings=false&include-short-copyright=false&include-copyright=false&include-passage-horizontal-lines=false&include-heading-horizontal-lines=false&indent-paragraphs=0&indent-poetry=false&indent-declares=0&indent-psalm-doxology=0';
  const res = UrlFetchApp.fetchAll(refs.map(r => ({
    url: 'https://api.esv.org/v3/passage/text/?q=' + encodeURIComponent(parseRef_(r).map(segText_).join('; ')) + '&' + opts,
    headers: { Authorization: 'Token ' + key }, muteHttpExceptions: true })));
  const out = {};
  res.forEach((x, k) => {
    if (x.getResponseCode() !== 200) return;
    const j = JSON.parse(x.getContentText());
    if (j.passages && j.passages.length) out[refs[k]] = j.passages.map(clean_ws_).join(' … ');
  });
  return out;
}

/** API.Bible: finds the Bible id for the abbreviation once, then fetches passages. */
function fetchApiBible_(abbr, refs) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('APIBIBLE_KEY');
  if (!key) return {};
  const base = apiBibleBase_(key);
  let bibleId = props.getProperty('APIBIBLE_' + abbr + '_ID');
  if (!bibleId) {
    const x = UrlFetchApp.fetch(base + '/bibles?language=eng&abbreviation=' + encodeURIComponent(abbr), { headers: { 'api-key': key }, muteHttpExceptions: true });
    const list = x.getResponseCode() === 200 ? (JSON.parse(x.getContentText()).data || []) : [];
    const hit = list.filter(b => String(b.abbreviation || b.abbreviationLocal || '').toUpperCase() === abbr)[0] || list[0];
    if (!hit) throw new Error(abbr + ' isn’t enabled on this API.Bible key.');
    bibleId = hit.id;
    props.setProperty('APIBIBLE_' + abbr + '_ID', bibleId);
  }
  const q = 'content-type=text&include-notes=false&include-titles=false&include-chapter-numbers=false&include-verse-numbers=false&include-verse-spans=false';
  const jobs = [];
  refs.forEach(r => parseRef_(r).forEach((s, i) => {
    const pid = s.v1 ? (s.code + '.' + s.ch + '.' + s.v1 + (s.v2 > s.v1 ? '-' + s.code + '.' + s.ch + '.' + s.v2 : '')) : (s.code + '.' + s.ch);
    jobs.push({ r: r, i: i, url: base + '/bibles/' + bibleId + '/passages/' + encodeURIComponent(pid) + '?' + q });
  }));
  const res = UrlFetchApp.fetchAll(jobs.map(j => ({ url: j.url, headers: { 'api-key': key }, muteHttpExceptions: true })));
  const parts = {};
  res.forEach((x, k) => {
    if (x.getResponseCode() !== 200) return;
    const d = JSON.parse(x.getContentText()).data || {};
    if (d.copyright) CacheService.getScriptCache().put('apibible_copyright_' + abbr, clean_ws_(d.copyright), 21600);
    (parts[jobs[k].r] = parts[jobs[k].r] || [])[jobs[k].i] = clean_ws_(d.content);
  });
  const out = {};
  refs.forEach(r => { const p = parts[r]; if (p && p.length === parseRef_(r).length && p.every(Boolean)) out[r] = p.join(' … '); });
  return out;
}
function apiBibleCopyright_(abbr) { return CacheService.getScriptCache().get('apibible_copyright_' + abbr) || ''; }

/** API.Bible has used more than one address; remember whichever answers. Override with Script Property APIBIBLE_BASE. */
function apiBibleBase_(key) {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty('APIBIBLE_BASE');
  if (saved) return saved.replace(/\/+$/, '');
  const bases = ['https://rest.api.bible/v1', 'https://api.scripture.api.bible/v1'];
  for (let i = 0; i < bases.length; i++) {
    try {
      const x = UrlFetchApp.fetch(bases[i] + '/bibles?abbreviation=WEB', { headers: { 'api-key': key }, muteHttpExceptions: true });
      if (x.getResponseCode() === 200) { props.setProperty('APIBIBLE_BASE', bases[i]); return bases[i]; }
    } catch (e) { /* try the next */ }
  }
  throw new Error('API.Bible didn’t answer. Check the key, or set APIBIBLE_BASE.');
}
