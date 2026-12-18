/**
 * Grace Prayers (WCYE) — Google Apps Script backend
 * Content lives in the bound Google Sheet: Settings, Categories, Prayers, Identity, Requests.
 * Standalone project: opens the Sheet by SHEET_ID. Run setup() once from the editor. Leaders manage everything at <site>/#/admin with the PIN
 * shown in the Settings tab (AdminPin).
 */

/** The Google Sheet that holds the content. */
const SHEET_ID = '1QWUAzgmRPDA8EZPM5GcWFP4VtMZQF376AN3FVrh14sg';

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SHEET_ID);
}

const SHEETS = { settings: 'Settings', categories: 'Categories', prayers: 'Prayers', identity: 'Identity', requests: 'Requests',
  scriptureTopics: 'Scripture Topics', scriptures: 'Scriptures' };

const HEADERS = {
  Settings: ['Key', 'Value', 'Notes'],
  Categories: ['Id', 'Title', 'Description', 'Icon', 'Note Lead', 'Note Links', 'Note Tail', 'Sort', 'Active'],
  Prayers: ['Id', 'Category Id', 'Title', 'Section', 'Paragraphs', 'Verse Reference', 'Verse Text', 'More Verses', 'Has Audio', 'Sort', 'Active'],
  Identity: ['Id', 'Title', 'Paragraphs', 'Verse Reference', 'Verse Text', 'Has Audio', 'Sort', 'Active'],
  Requests: ['Id', 'Received', 'First Name', 'Last Name', 'Phone', 'Call Back', 'Prayer Request', 'Status', 'Handled By', 'Notes', 'Updated'],
  'Scripture Topics': ['Id', 'Title', 'Description', 'Sort', 'Active'],
  Scriptures: ['Id', 'Topic Id', 'Reference', 'Summary', 'Verse Text', 'Sort', 'Active']
};

const REQUEST_STATUSES = ['New', 'Praying', 'Called back', 'Closed'];
const ICONS = ['home', 'wind', 'cloud', 'level', 'refresh', 'users', 'heart', 'book', 'shield', 'check'];

const DEFAULT_SETTINGS = [
  ['AppTitle', 'Grace Prayers', 'Shown under the logo and in the browser tab'],
  ['Tagline', 'Short prayers for real days.', 'Line above the prayer of the day'],
  ['RequestEmail', '', 'Altar Ministry inbox for new prayer requests (comma-separate several)'],
  ['RequestTeamName', 'WCYE Youth Altar Ministry Team', 'Team name used on the request page'],
  ['AudioBaseUrl', 'https://prayer.wcye.org/audio/', 'Folder holding <Id>.mp3 narration files; blank turns recordings off'],
  ['LogoLightUrl', 'https://prayer.wcye.org/logo-navy.png', 'Header logo in light mode'],
  ['LogoDarkUrl', 'https://prayer.wcye.org/logo-cream.png', 'Header logo in dark mode'],
  ['TranslationAbbr', 'WEB', 'Bible translation shown under each verse'],
  ['TranslationName', 'World English Bible', ''],
  ['TranslationLinks', 'NLT, AMP, EASY', 'Other translations shown as buttons under each verse; each opens that passage on Bible Gateway. Use Bible Gateway codes (NLT, AMP, EASY, ERV, NKJV, KJV, MSG). Leave blank for none.'],
  ['TranslationSwitch', 'WEB, KJV, BSB, NIV, NLT, MSG, ESV', 'Translations offered as switch buttons on each verse, in order. Available: WEB, KJV, BSB, ASV, BBE, DARBY, OEB, NIV, NLT, MSG, ESV. NIV, NLT and MSG need APIBIBLE_KEY, and ESV needs ESV_API_KEY, in Script Properties.'],
  ['PublicUrl', 'https://prayer.wcye.org/', 'Address used in share, copy and email links'],
  ['ShareEmail', 'On', 'On: Email buttons send from the app to an address the reader types. Off: they open the reader’s own email app.'],
  ['TopicMerges', 'family-issues-loved-ones-children = family, healing-barren-womb = healing, overcoming-fear-and-worry = fear, deliverance-mentally-disturbed = mental, marriage = relationships, singles-finding-a-mate = relationships', 'Combine topics: a scripture topic shown on a prayer topic’s page, or as a section of another scripture topic, instead of as its own tile. Pairs of scripture-topic-id = prayer-topic-id or scripture-topic-id, separated by commas. Topics with the same name (like Salvation) combine automatically.'],
  ['ShareEmailDailyLimit', '60', 'Most emails the app sends per day from Email buttons (Gmail allows about 100 a day in total; 10 are kept for prayer requests)'],
  ['AdminPin', '', 'PIN for the leader area at /#/admin (4–8 digits). Never sent to the public page.']
];
const PUBLIC_SETTING_KEYS = DEFAULT_SETTINGS.map(r => r[0]).filter(k => k !== 'AdminPin');

const CACHE_KEY = 'appdata_v3';

/* =================== Web app =================== */

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(getSettings_().AppTitle || 'Grace Prayers')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** Public content (active rows only), cached. */
function getAppData() {
  const hit = cacheGetBig_(CACHE_KEY);
  if (hit) return JSON.parse(hit);
  const data = buildPublicData_();
  cachePutBig_(CACHE_KEY, JSON.stringify(data), 60);
  return data;
}

function buildPublicData_() {
  const s = getSettings_();
  return {
    settings: {
      appTitle: s.AppTitle || 'Grace Prayers',
      tagline: s.Tagline || '',
      teamName: s.RequestTeamName || 'WCYE Youth Altar Ministry Team',
      audioBaseUrl: String(s.AudioBaseUrl || '').trim(),
      logoLight: String(s.LogoLightUrl || '').trim(),
      logoDark: String(s.LogoDarkUrl || '').trim(),
      translationAbbr: s.TranslationAbbr || '',
      translationName: s.TranslationName || '',
      translations: (function () { try { return availableTranslations_(); } catch (e) { return []; } })(),
      translationLinks: String(s.TranslationLinks === undefined ? 'NLT, AMP, EASY' : s.TranslationLinks).split(/[,\s]+/).map(x => x.trim().toUpperCase()).filter(x => /^[A-Z0-9-]{2,12}$/.test(x)).slice(0, 8),
      publicUrl: String(s.PublicUrl || '').trim(),
      shareEmail: !/^(off|no|false|0)$/i.test(String(s.ShareEmail || 'On').trim()),
      topicMerges: String(s.TopicMerges === undefined ? 'family-issues-loved-ones-children = family, healing-barren-womb = healing, overcoming-fear-and-worry = fear, deliverance-mentally-disturbed = mental, marriage = relationships, singles-finding-a-mate = relationships' : s.TopicMerges).split(',').reduce((m, pair) => { const x = pair.split('=').map(v => slug_(v)); if (x.length === 2 && x[0] && x[1]) m[x[0]] = x[1]; return m; }, {})
    },
    categories: readCategories_().filter(c => c.active).map(stripAdmin_),
    prayers: readPrayers_().filter(p => p.active).map(stripAdmin_),
    identity: readIdentity_().filter(p => p.active).map(stripAdmin_),
    scriptureTopics: readScriptureTopics_().filter(t => t.active).map(stripAdmin_),
    scriptures: readScriptures_().filter(x => x.active).map(stripAdmin_)
  };
}

/** Prayer request from the public form. */
function submitPrayerRequest(form) {
  form = form || {};
  if (String(form.website || form._honey || '').trim()) return { ok: true }; // honeypot

  const first = clean_(form.firstName, 60);
  const last = clean_(form.lastName, 60);
  const digits = phoneDigits_(form.phone);
  const callBack = String(form.callBack || '').toLowerCase();
  const text = clean_(form.request, 4000);
  if (!first) return { ok: false, error: 'Add your first name so the team knows who you are.' };
  if (!last) return { ok: false, error: 'Add your last name too.' };
  if (digits.length < 10) return { ok: false, error: 'Enter a 10-digit phone number, including the area code. For example, (770) 555-0123.' };
  if (callBack !== 'yes' && callBack !== 'no') return { ok: false, error: 'Choose whether you would like a call back.' };
  if (!text) return { ok: false, error: 'Write what you want them to pray about.' };

  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('req_count') || 0);
  if (n >= 8) return { ok: false, error: 'A lot of requests just came in. Please try again in a few minutes, or talk to a leader you trust.' };
  cache.put('req_count', String(n + 1), 600);

  const phone = formatPhone_(digits);
  const id = Utilities.getUuid().slice(0, 8);
  withLock_(() => sheet_(SHEETS.requests).appendRow([id, new Date(), first, last, phone, callBack === 'yes' ? 'Yes' : 'No', text, 'New', '', '', new Date()]));

  const s = getSettings_();
  const to = String(s.RequestEmail || '').trim();
  if (to) {
    sendRequestEmail_(to, { first, last, phone, callBack: callBack === 'yes' ? 'Yes' : 'No', text },
      'WCYE Youth Altar Ministry prayer request' + (callBack === 'yes' ? ' (call back requested)' : ''), '');
  }
  return { ok: true };
}

/* =================== Leader area (PIN) =================== */

function adminLogin(pin) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('adm_fails') || 0);
  if (fails >= 10) return { ok: false, error: 'Too many tries. Wait 15 minutes and try again.' };
  const real = String(getSettings_().AdminPin || '').trim();
  if (!real) return { ok: false, error: 'No PIN is set yet. Add one to AdminPin on the Settings tab of the Sheet.' };
  if (String(pin || '').trim() !== real) {
    cache.put('adm_fails', String(fails + 1), 900);
    return { ok: false, error: 'That PIN didn’t work.' };
  }
  cache.remove('adm_fails');
  const token = Utilities.getUuid();
  cache.put('adm_' + token, '1', 21600); // 6 hours
  return { ok: true, token: token, data: adminData_() };
}

function adminLogout(token) { CacheService.getScriptCache().remove('adm_' + token); return { ok: true }; }

function adminGetAll(token) { auth_(token); return adminData_(); }

/** kind: prayers | identity | categories | scriptures | scriptureTopics. originalId blank for a new row. */
function adminSave(token, kind, item, originalId) {
  auth_(token);
  item = item || {};
  const sheetName = { prayers: SHEETS.prayers, identity: SHEETS.identity, categories: SHEETS.categories,
    scriptures: SHEETS.scriptures, scriptureTopics: SHEETS.scriptureTopics }[kind];
  if (!sheetName) throw new Error('Unknown type.');

  const title = clean_(item.title, 120);
  if (!title) throw new Error(kind === 'scriptures' ? 'Add the scripture reference.' : 'Add a title.');
  let id = slug_(item.id || (originalId ? originalId : (kind === 'scriptures' ? (item.topicId || '') + '-' + title : title)));
  if (!id) throw new Error('Add an Id using letters, numbers and dashes.');

  const existing = { prayers: readPrayers_, identity: readIdentity_, categories: readCategories_,
    scriptures: readScriptures_, scriptureTopics: readScriptureTopics_ }[kind]();
  if (existing.some(r => r.id === id && r.id !== originalId)) throw new Error('Another item already uses the Id "' + id + '".');
  if (originalId && !existing.some(r => r.id === originalId)) throw new Error('That item no longer exists. Refresh and try again.');

  const sort = Number(item.sort) || (originalId ? 0 : (existing.reduce((m, r) => Math.max(m, r.sort || 0), 0) + 10));
  const active = item.active !== false;
  let row;
  if (kind === 'prayers') {
    const cats = readCategories_().map(c => c.id);
    if (cats.indexOf(item.categoryId) < 0) throw new Error('Pick a category.');
    const paras = cleanParas_(item.paragraphs);
    if (!paras.length) throw new Error('Add the prayer text.');
    row = [id, item.categoryId, title, clean_(item.section, 60), paras.join('\n\n'),
      clean_(item.verseRef, 80), clean_(item.verseText, 1500), cleanVerses_(item.moreVerses), !!item.audio, sort, active];
  } else if (kind === 'identity') {
    const paras = cleanParas_(item.paragraphs);
    if (!paras.length) throw new Error('Add the text.');
    row = [id, title, paras.join('\n\n'), clean_(item.verseRef, 80), clean_(item.verseText, 1500), !!item.audio, sort, active];
  } else if (kind === 'scriptures') {
    if (readScriptureTopics_().map(t => t.id).indexOf(item.topicId) < 0) throw new Error('Pick a topic.');
    const text = clean_(String(item.text || '').replace(/\s*\n\s*/g, ' '), 4000);
    if (!text) throw new Error('Add the verse text.');
    row = [id, item.topicId, title, clean_(item.summary, 200), text, sort, active];
  } else if (kind === 'scriptureTopics') {
    row = [id, title, clean_(item.description, 300), sort, active];
  } else {
    const icon = ICONS.indexOf(item.icon) >= 0 ? item.icon : 'check';
    const links = String(item.noteLinks || '').split('\n').map(l => l.trim()).filter(Boolean)
      .filter(l => /\|\s*(tel:|sms:|mailto:|https:\/\/)/i.test(l)).join('\n');
    row = [id, title, clean_(item.description, 300), icon, clean_(item.noteLead, 400), links, clean_(item.noteTail, 100), sort, active];
  }

  withLock_(() => {
    const sh = sheet_(sheetName);
    const r = originalId ? findRow_(sh, originalId) : 0;
    if (r) {
      if (!Number(item.sort)) row[row.length - 2] = sh.getRange(r, row.length - 1).getValue() || 10;
      sh.getRange(r, 1, 1, row.length).setValues([row]);
    } else {
      sh.appendRow(row);
    }
    // Keep prayers attached when a category Id changes.
    if (kind === 'categories' && originalId && originalId !== id) {
      const ps = sheet_(SHEETS.prayers), v = ps.getDataRange().getValues();
      for (let i = 1; i < v.length; i++) if (v[i][1] === originalId) ps.getRange(i + 1, 2).setValue(id);
    }
    // Keep scriptures attached when a topic Id changes.
    if (kind === 'scriptureTopics' && originalId && originalId !== id) {
      const ss2 = sheet_(SHEETS.scriptures), v2 = ss2.getDataRange().getValues();
      for (let i = 1; i < v2.length; i++) if (v2[i][1] === originalId) ss2.getRange(i + 1, 2).setValue(id);
    }
  });
  clearCache();
  return { ok: true, id: id, data: adminData_(), pub: buildPublicData_() };
}

function adminDelete(token, kind, id) {
  auth_(token);
  const sheetName = { prayers: SHEETS.prayers, identity: SHEETS.identity, categories: SHEETS.categories, requests: SHEETS.requests,
    scriptures: SHEETS.scriptures, scriptureTopics: SHEETS.scriptureTopics }[kind];
  if (!sheetName) throw new Error('Unknown type.');
  if (kind === 'scriptureTopics' && readScriptures_().some(x => x.topicId === id)) {
    throw new Error('Move or delete the scriptures in this topic first.');
  }
  if (kind === 'categories' && readPrayers_().some(p => p.categoryId === id)) {
    throw new Error('Move or delete the prayers in this category first.');
  }
  withLock_(() => {
    const sh = sheet_(sheetName), r = findRow_(sh, id);
    if (!r) throw new Error('That item no longer exists.');
    sh.deleteRow(r);
  });
  if (kind !== 'requests') clearCache();
  return { ok: true, data: adminData_(), pub: buildPublicData_() };
}

function adminUpdateRequest(token, id, fields) {
  auth_(token);
  fields = fields || {};
  const status = REQUEST_STATUSES.indexOf(fields.status) >= 0 ? fields.status : 'New';
  withLock_(() => {
    const sh = sheet_(SHEETS.requests), r = findRow_(sh, id);
    if (!r) throw new Error('That request no longer exists.');
    sh.getRange(r, 8, 1, 4).setValues([[status, clean_(fields.handledBy, 80), clean_(fields.notes, 2000), new Date()]]);
  });
  return { ok: true, data: adminData_() };
}

function adminEmailRequest(token, id, to, message) {
  auth_(token);
  to = String(to || '').split(/[,;\s]+/).filter(Boolean);
  if (!to.length || !to.every(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) throw new Error('Enter a valid email address.');
  const req = readRequests_().filter(r => r.id === id)[0];
  if (!req) throw new Error('That request no longer exists.');
  sendRequestEmail_(to.join(','), { first: req.firstName, last: req.lastName, phone: req.phone, callBack: req.callBack, text: req.request,
    status: req.status, handledBy: req.handledBy, notes: req.notes, received: req.received },
    'Prayer request from ' + req.firstName + ' ' + req.lastName, clean_(message, 2000));
  return { ok: true };
}

function adminSaveSettings(token, values) {
  auth_(token);
  values = values || {};
  const pin = String(values.AdminPin || '').trim();
  if (pin && !/^\d{4,8}$/.test(pin)) throw new Error('The PIN must be 4 to 8 digits.');
  withLock_(() => {
    const sh = sheet_(SHEETS.settings), v = sh.getDataRange().getValues();
    const rowOf = {}; for (let i = 1; i < v.length; i++) rowOf[v[i][0]] = i + 1;
    DEFAULT_SETTINGS.forEach(d => {
      const k = d[0];
      if (k === 'AdminPin' && !pin) return;
      if (!(k in values) && k !== 'AdminPin') return;
      const val = k === 'AdminPin' ? pin : clean_(values[k], 500);
      if (rowOf[k]) sh.getRange(rowOf[k], 2).setValue(val); else sh.appendRow([k, val, d[2]]);
    });
  });
  clearCache();
  return { ok: true, data: adminData_(), pub: buildPublicData_() };
}

function adminData_() {
  const s = getSettings_();
  const settings = DEFAULT_SETTINGS.filter(d => d[0] !== 'AdminPin').map(d => ({ key: d[0], value: s[d[0]] == null ? String(d[1]) : String(s[d[0]]), note: d[2] }));
  return {
    settings: settings,
    statuses: REQUEST_STATUSES,
    icons: ICONS,
    categories: readCategories_(),
    prayers: readPrayers_(),
    identity: readIdentity_(),
    scriptureTopics: readScriptureTopics_(),
    scriptures: readScriptures_(),
    requests: readRequests_().reverse()
  };
}

/* =================== Setup & maintenance =================== */

/** Creates the tabs and loads the starter content. Safe to re-run: only fills empty tabs. */
function setup() {
  const ss = ss_();
  Object.keys(HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]])
        .setFontWeight('bold').setBackground('#121b33').setFontColor('#f5f0e6');
      sh.setFrozenRows(1);
    }
  });

  const set = ss.getSheetByName(SHEETS.settings);
  if (set.getLastRow() < 2) {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const rows = DEFAULT_SETTINGS.map(r => r[0] === 'AdminPin' ? [r[0], pin, r[2]] : r);
    set.getRange(2, 1, rows.length, 3).setValues(rows);
    set.getRange(2, 2, rows.length, 1).setNumberFormat('@');
  }

  const seed = SEED;
  fillIfEmpty_(SHEETS.categories, seed.categories.map((c, i) => [
    c.id, c.title, c.description, c.icon, c.note ? c.note.lead || '' : '',
    c.note && c.note.links ? c.note.links.map(l => l.label + ' | ' + l.href).join('\n') : '',
    c.note ? c.note.tail || '' : '', (i + 1) * 10, true]));
  fillIfEmpty_(SHEETS.prayers, seed.prayers.map((p, i) => [
    p.id, p.categoryId, p.title, /^trauma-/.test(p.id) ? 'Trauma' : '', p.paragraphs.join('\n\n'),
    p.verse ? p.verse.reference : '', p.verse ? p.verse.text : '',
    (p.verses || []).map(v => v.reference + ' | ' + v.text).join('\n'), true, (i + 1) * 10, true]));
  fillIfEmpty_(SHEETS.identity, seed.identity.map((p, i) => [
    p.id, p.title, p.paragraphs.join('\n\n'), p.verse ? p.verse.reference : '', p.verse ? p.verse.text : '', false, (i + 1) * 10, true]));

  fillScriptures_();

  ['Categories', 'Prayers', 'Identity', 'Requests', 'Scriptures'].forEach(n => {
    const sh = ss.getSheetByName(n);
    sh.getDataRange().setWrap(true).setVerticalAlignment('top');
    ['Paragraphs', 'Prayer Request', 'Verse Text'].forEach(col => {
      const idx = HEADERS[n].indexOf(col);
      if (idx >= 0) sh.setColumnWidth(idx + 1, 480);
    });
  });
  const sheet1 = ss.getSheetByName('Sheet1');
  if (sheet1 && sheet1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sheet1);
  clearCache();
  Logger.log('Set up. Your leader PIN is on the Settings tab (AdminPin).');
}

/** Adds the Scripture Topics and Scriptures tabs and loads the CDM list. Safe to re-run: only fills empty tabs. */
function setupScriptures() {
  const ss = ss_();
  ['Scripture Topics', 'Scriptures'].forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]])
        .setFontWeight('bold').setBackground('#121b33').setFontColor('#f5f0e6');
      sh.setFrozenRows(1);
    }
  });
  fillScriptures_();
  const sh = ss.getSheetByName('Scriptures');
  sh.getDataRange().setWrap(true).setVerticalAlignment('top');
  sh.setColumnWidth(5, 480);
  clearCache();
  Logger.log('Scriptures added: ' + (sh.getLastRow() - 1));
}

function fillScriptures_() {
  if (typeof SCRIPTURE_SEED === 'undefined') return;
  fillIfEmpty_(SHEETS.scriptureTopics, SCRIPTURE_SEED.topics.map((t, i) => [t.id, t.title, t.description || '', (i + 1) * 10, true]));
  fillIfEmpty_(SHEETS.scriptures, SCRIPTURE_SEED.scriptures.map((x, i) => [x.id, x.topicId, x.reference, x.summary, x.text, (i + 1) * 10, true]));
}

function clearCache() {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(CACHE_KEY + '_n') || 0);
  const keys = [CACHE_KEY, CACHE_KEY + '_n'];
  for (let i = 0; i < Math.max(n, 8); i++) keys.push(CACHE_KEY + '_' + i);
  cache.removeAll(keys);
}

/** CacheService holds at most 100 KB per key, so large values are split across keys. */
function cachePutBig_(key, str, seconds) {
  try {
    const size = 90000, parts = {};
    let n = 0;
    for (let i = 0; i < str.length; i += size) parts[key + '_' + (n++)] = str.slice(i, i + size);
    parts[key + '_n'] = String(n);
    CacheService.getScriptCache().putAll(parts, seconds);
  } catch (e) { /* caching is best effort */ }
}
function cacheGetBig_(key) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(key + '_n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + '_' + i);
  const got = cache.getAll(keys);
  if (Object.keys(got).length !== n) return null;
  return keys.map(k => got[k]).join('');
}

function onEdit(e) {
  const name = e && e.range && e.range.getSheet().getName();
  if (name && name !== SHEETS.requests) clearCache();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Grace Prayers')
    .addItem('Refresh site content now', 'clearCache')
    .addItem('Run setup (fills empty tabs only)', 'setup')
    .addToUi();
}

/* =================== Readers =================== */

function readCategories_() {
  return readRows_(SHEETS.categories).map(r => ({
    id: r['Id'], title: r['Title'], description: r['Description'] || '', icon: r['Icon'] || 'check',
    note: (r['Note Lead'] || r['Note Links']) ? { lead: r['Note Lead'] || '', links: parseLinks_(r['Note Links']), tail: r['Note Tail'] || '' } : null,
    noteLead: r['Note Lead'] || '', noteLinks: r['Note Links'] || '', noteTail: r['Note Tail'] || '',
    sort: Number(r['Sort']) || 0, active: isActive_(r)
  })).sort(bySort_);
}
function readPrayers_() {
  return readRows_(SHEETS.prayers).map(r => ({
    id: r['Id'], categoryId: r['Category Id'], title: r['Title'], section: r['Section'] || '',
    paragraphs: splitParagraphs_(r['Paragraphs']),
    verse: r['Verse Reference'] ? { reference: r['Verse Reference'], text: r['Verse Text'] } : null,
    verses: parseVerses_(r['More Verses']), moreVerses: r['More Verses'] || '',
    audio: truthy_(r['Has Audio']), sort: Number(r['Sort']) || 0, active: isActive_(r)
  })).sort(bySort_);
}
function readIdentity_() {
  return readRows_(SHEETS.identity).map(r => ({
    id: r['Id'], title: r['Title'], paragraphs: splitParagraphs_(r['Paragraphs']),
    verse: r['Verse Reference'] ? { reference: r['Verse Reference'], text: r['Verse Text'] } : null,
    audio: truthy_(r['Has Audio']), sort: Number(r['Sort']) || 0, active: isActive_(r)
  })).sort(bySort_);
}
function readScriptureTopics_() {
  try { sheet_(SHEETS.scriptureTopics); } catch (e) { return []; }
  return readRows_(SHEETS.scriptureTopics).map(r => ({
    id: r['Id'], title: r['Title'], description: r['Description'] || '', sort: Number(r['Sort']) || 0, active: isActive_(r)
  })).sort(bySort_);
}
function readScriptures_() {
  try { sheet_(SHEETS.scriptures); } catch (e) { return []; }
  return readRows_(SHEETS.scriptures).map(r => ({
    id: r['Id'], topicId: r['Topic Id'], reference: r['Reference'], summary: r['Summary'] || '',
    text: String(r['Verse Text'] || ''), sort: Number(r['Sort']) || 0, active: isActive_(r)
  })).sort(bySort_);
}
function readRequests_() {
  const tz = Session.getScriptTimeZone();
  const fmt = d => d instanceof Date ? Utilities.formatDate(d, tz, 'EEE MMM d, yyyy h:mm a') : String(d || '');
  return readRows_(SHEETS.requests).map(r => ({
    id: String(r['Id']), received: fmt(r['Received']), firstName: r['First Name'], lastName: r['Last Name'],
    phone: r['Phone'], callBack: r['Call Back'], request: r['Prayer Request'], status: r['Status'] || 'New',
    handledBy: r['Handled By'] || '', notes: r['Notes'] || '', updated: fmt(r['Updated'])
  }));
}
function stripAdmin_(o) {
  const c = {}; Object.keys(o).forEach(k => { if (['active', 'sort', 'moreVerses', 'noteLead', 'noteLinks', 'noteTail'].indexOf(k) < 0) c[k] = o[k]; });
  return c;
}

/* =================== Helpers =================== */

function auth_(token) {
  if (!token || !CacheService.getScriptCache().get('adm_' + token)) throw new Error('SIGNED_OUT');
}
function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Missing tab "' + name + '". Run setup() first.');
  return sh;
}
function readRows_(name) {
  const values = sheet_(name).getDataRange().getValues();
  const head = values.shift() || [];
  return values.filter(r => String(r[0]).trim()).map(r => {
    const o = {}; head.forEach((h, i) => { o[String(h).trim()] = typeof r[i] === 'string' ? r[i].trim() : r[i]; }); return o;
  });
}
function findRow_(sh, id) {
  const ids = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues();
  for (let i = 1; i < ids.length; i++) if (String(ids[i][0]).trim() === String(id)) return i + 1;
  return 0;
}
function getSettings_() {
  const out = {};
  try { readRows_(SHEETS.settings).forEach(r => { out[r['Key']] = r['Value']; }); } catch (e) { /* before setup */ }
  return out;
}
function fillIfEmpty_(name, rows) {
  const sh = sheet_(name);
  if (sh.getLastRow() > 1 || !rows.length) return;
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function sendRequestEmail_(to, r, subject, message) {
  const rows = [['First name', r.first], ['Last name', r.last], ['Phone', r.phone], ['Call back requested', r.callBack], ['Prayer request', r.text]];
  if (r.received) rows.unshift(['Received', r.received]);
  if (r.status) rows.push(['Status', r.status]);
  if (r.handledBy) rows.push(['Handled by', r.handledBy]);
  if (r.notes) rows.push(['Notes', r.notes]);
  const html = (message ? '<p style="font-family:Arial,sans-serif;white-space:pre-wrap">' + esc_(message) + '</p>' : '') +
    '<table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif">' +
    rows.map(x => '<tr><th align="left" style="border:1px solid #ddd;background:#f5f0e6">' + esc_(x[0]) +
      '</th><td style="border:1px solid #ddd;white-space:pre-wrap">' + esc_(x[1]) + '</td></tr>').join('') + '</table>' +
    '<p style="font-family:Arial,sans-serif;color:#666;font-size:12px">Please keep this request confidential.</p>';
  MailApp.sendEmail({ to: to, subject: subject, htmlBody: html,
    body: (message ? message + '\n\n' : '') + rows.map(x => x[0] + ': ' + x[1]).join('\n'), name: 'Grace Prayers' });
}
function phoneDigits_(v) { let d = String(v || '').replace(/\D/g, ''); if (d.charAt(0) === '1' && d.length >= 11) d = d.slice(1); return d; }
function formatPhone_(d) { const a = d.slice(0, 10), x = d.slice(10); const s = '(' + a.slice(0, 3) + ') ' + a.slice(3, 6) + '-' + a.slice(6); return x ? s + ' ' + x : s; }
function slug_(v) { return String(v || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60); }
function cleanParas_(v) { return String(v || '').replace(/\r/g, '').split(/\n\s*\n/).map(s => clean_(s.replace(/\s*\n\s*/g, ' '), 3000)).filter(Boolean); }
function cleanVerses_(v) { return String(v || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l.indexOf('|') > 0).map(l => clean_(l, 1600)).join('\n'); }
function truthy_(v) { return v === true || /^(true|yes|y|1)$/i.test(String(v).trim()); }
function isActive_(r) { return r['Active'] === '' || r['Active'] === undefined ? true : truthy_(r['Active']); }
function bySort_(a, b) { return (a.sort || 0) - (b.sort || 0); }
function splitParagraphs_(v) { return String(v || '').split(/\n\s*\n/).map(s => s.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean); }
function parseLinks_(v) {
  return String(v || '').split('\n').map(l => l.split('|').map(s => s.trim())).filter(p => p[0] && p[1])
    .filter(p => /^(tel:|sms:|mailto:|https:\/\/)/i.test(p[1])).map(p => ({ label: p[0], href: p[1] }));
}
function parseVerses_(v) {
  return String(v || '').split('\n').map(l => { const i = l.indexOf('|'); return i > 0 ? { reference: l.slice(0, i).trim(), text: l.slice(i + 1).trim() } : null; }).filter(Boolean);
}
function clean_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max); }
/* =================== Email from the app =================== */
/**
 * Public "Email" buttons send from the ministry account. The server builds the message from the
 * item's Id, so only app content (plus a short note) can be sent. Limits: 5 addresses per send,
 * ShareEmailDailyLimit per day, a burst limit, and a reserve kept for prayer-request emails.
 */
const SHARE_MAX_TO = 5;
const SHARE_RESERVE = 10;   // daily Gmail quota kept back for prayer requests

function sendShareEmail(req) {
  req = req || {};
  if (String(req.website || '').trim()) return { ok: true };   // honeypot
  const s = getSettings_();
  if (/^(off|no|false|0)$/i.test(String(s.ShareEmail || 'On').trim())) return { ok: false, error: 'Email from the app is turned off. Tap “Open my email app” instead.' };

  const to = String(req.to || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!to.length) return { ok: false, error: 'Enter an email address.' };
  if (to.length > SHARE_MAX_TO) return { ok: false, error: 'Send to ' + SHARE_MAX_TO + ' addresses or fewer at a time.' };
  const bad = to.filter(e => !/^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$/i.test(e));
  if (bad.length) return { ok: false, error: 'Check this address: ' + bad[0] };
  const from = clean_(req.name, 60);
  const note = clean_(String(req.note || '').replace(/https?:\/\/\S+/gi, ''), 300);   // no links in notes

  const item = shareItem_(String(req.key || ''), String(req.translation || 'WEB').toUpperCase());
  if (!item) return { ok: false, error: 'Only items that are showing on the site can be emailed.' };

  // limits
  const cache = CacheService.getScriptCache();
  const burst = Number(cache.get('share_burst') || 0);
  if (burst >= 15) return { ok: false, error: 'A lot of emails just went out. Please try again in a few minutes.' };
  const full = { ok: false, error: 'The app has sent all its emails for today. Tap “Open my email app” instead, or try again tomorrow.' };
  if (MailApp.getRemainingDailyQuota() < to.length + SHARE_RESERVE) return full;
  const limit = Math.max(0, Number(s.ShareEmailDailyLimit) || 60);
  const props = PropertiesService.getScriptProperties();
  const k = 'share_' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  const okay = withLock_(() => {
    const n = Number(props.getProperty(k) || 0);
    if (n + to.length > limit) return false;
    if (!n) Object.keys(props.getProperties()).forEach(x => { if (/^share_\d{8}$/.test(x) && x !== k) props.deleteProperty(x); });   // drop old days
    props.setProperty(k, String(n + to.length));
    return true;
  });
  if (!okay) return full;
  cache.put('share_burst', String(burst + 1), 600);

  const html = shareHtml_(item, from, note), body = shareText_(item, from, note);
  try {
    // one message per recipient, so addresses aren't shared with each other
    to.forEach(addr => MailApp.sendEmail({ to: addr, subject: item.subject, htmlBody: html, body: body, name: s.AppTitle || 'Grace Prayers' }));
  } catch (e) {
    return { ok: false, error: 'The email couldn’t be sent right now. Tap “Open my email app” instead.' };
  }
  return { ok: true, sent: to.length };
}

/** Turns p:<id>, i:<id>, idall, s:<id>, st:<id> into blocks of text and verses. */
function shareItem_(key, code) {
  const d = getAppData(), i = key.indexOf(':'), kind = i < 0 ? key : key.slice(0, i), id = i < 0 ? '' : key.slice(i + 1);
  const base = String(d.settings.publicUrl || '').replace(/#.*$/, '').replace(/\/?$/, '/');
  const topicOf = tid => d.scriptureTopics.filter(t => t.id === tid)[0];
  const scripBlock = x => { const t = topicOf(x.topicId); return { title: x.reference, lead: x.summary || '', paras: [], verses: [{ reference: x.reference, text: x.text }], kicker: t ? t.title : '', url: base + '#/s/' + encodeURIComponent(x.id) }; };
  const identBlock = a => ({ title: a.title, paras: a.paragraphs || [], verses: a.verse ? [a.verse] : [], kicker: 'Who God says I am', url: base + '#/identity' });
  let subject = '', blocks = [];
  if (kind === 'p') {
    const p = d.prayers.filter(x => x.id === id)[0]; if (!p) return null;
    const c = d.categories.filter(x => x.id === p.categoryId)[0];
    subject = p.title;
    blocks = [{ title: p.title, paras: p.paragraphs || [], verses: (p.verse ? [p.verse] : []).concat(p.verses || []), kicker: c ? c.title : '', url: base + '#/p/' + encodeURIComponent(p.id) }];
  } else if (kind === 'i') {
    const a = d.identity.filter(x => x.id === id)[0]; if (!a) return null;
    subject = a.title; blocks = [identBlock(a)];
  } else if (kind === 'idall') {
    if (!d.identity.length) return null;
    subject = 'Who God says I am'; blocks = d.identity.map(identBlock);
  } else if (kind === 's') {
    const x = d.scriptures.filter(y => y.id === id)[0]; if (!x) return null;
    subject = x.reference + (x.summary ? ' — ' + x.summary : ''); blocks = [scripBlock(x)];
  } else if (kind === 'st') {
    const t = topicOf(id); if (!t) return null;
    const xs = d.scriptures.filter(x => x.topicId === id); if (!xs.length) return null;
    subject = t.title + ' — scriptures'; blocks = xs.map(scripBlock);
  } else return null;

  // chosen translation (falls back to WEB per verse)
  const notices = [];
  blocks.forEach(b => b.verses.forEach(v => { v.code = 'WEB'; }));
  if (code && code !== 'WEB') {
    try {
      const refs = [];
      blocks.forEach(b => b.verses.forEach(v => { if (refs.indexOf(v.reference) < 0) refs.push(v.reference); }));
      const r = getVerses(refs.slice(0, 40), code);
      let used = false;
      blocks.forEach(b => b.verses.forEach(v => { if (r.texts[v.reference]) { v.text = r.texts[v.reference]; v.code = code; used = true; } }));
      const t = TRANSLATIONS[code];
      if (used && t && t.key) notices.push(r.notice + (r.link ? ' ' + r.link : ''));
    } catch (e) { /* send in WEB */ }
  }
  return { subject: clean_(subject, 150), blocks: blocks, notices: notices, appTitle: d.settings.appTitle || 'Grace Prayers', home: base };
}

function shareHtml_(item, from, note) {
  const f = 'font-family:Georgia,serif;', sans = 'font-family:Arial,Helvetica,sans-serif;';
  const intro = (from || note) ? '<div style="' + sans + 'background:#f5f0e6;border-radius:10px;padding:12px 14px;margin:0 0 18px;color:#1f2a44">' +
    (from ? '<p style="margin:0 0 4px;font-weight:bold">' + esc_(from) + ' sent you this from ' + esc_(item.appTitle) + '.</p>' : '') +
    (note ? '<p style="margin:0;white-space:pre-wrap">' + esc_(note) + '</p>' : '') + '</div>' : '';
  const blocks = item.blocks.map(b =>
    '<div style="margin:0 0 26px">' +
    (b.kicker ? '<p style="' + sans + 'margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#8a6d2f">' + esc_(b.kicker) + '</p>' : '') +
    '<h2 style="' + f + 'margin:0 0 10px;font-size:22px;color:#1f2a44">' + esc_(b.title) + '</h2>' +
    (b.lead ? '<p style="' + sans + 'margin:0 0 10px;font-style:italic;color:#444">' + esc_(b.lead) + '</p>' : '') +
    b.paras.map(p => '<p style="' + f + 'margin:0 0 12px;font-size:17px;line-height:1.55;color:#222">' + esc_(p) + '</p>').join('') +
    b.verses.map(v => '<blockquote style="' + f + 'margin:12px 0;padding:10px 14px;border-left:4px solid #c9a24a;background:#faf7f0;font-size:16px;line-height:1.5;color:#222">' +
      esc_(v.text) + '<br><span style="' + sans + 'font-size:13px;color:#555">' + esc_(v.reference) + ' (' + esc_(v.code) + ')</span></blockquote>').join('') +
    (b.url && item.blocks.length === 1 ? '<p style="' + sans + 'margin:8px 0 0"><a href="' + esc_(b.url) + '" style="color:#1f4fa0">Open in ' + esc_(item.appTitle) + '</a></p>' : '') +
    '</div>').join('<hr style="border:0;border-top:1px solid #e5dccb;margin:0 0 22px">');
  const foot = '<p style="' + sans + 'font-size:12px;color:#777;margin:18px 0 0">' +
    item.notices.map(n => esc_(n) + '<br>').join('') +
    'Sent from <a href="' + esc_(item.home) + '" style="color:#777">' + esc_(item.appTitle) + '</a>' + (from ? ' at the request of ' + esc_(from) : '') + '.</p>';
  return '<div style="max-width:620px;margin:0 auto;padding:8px">' + intro + blocks + foot + '</div>';
}

function shareText_(item, from, note) {
  const out = [];
  if (from) out.push(from + ' sent you this from ' + item.appTitle + '.');
  if (note) out.push(note);
  if (out.length) out.push('');
  item.blocks.forEach((b, i) => {
    if (i) out.push('———', '');
    out.push(b.title); if (b.lead) out.push(b.lead); out.push('');
    b.paras.forEach(p => out.push(p, ''));
    b.verses.forEach(v => out.push(v.text, v.reference + ' (' + v.code + ')', ''));
    if (b.url && item.blocks.length === 1) out.push(b.url, '');
  });
  item.notices.forEach(n => out.push(n));
  out.push('Sent from ' + item.appTitle + ' ' + item.home);
  return out.join('\n');
}

function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
