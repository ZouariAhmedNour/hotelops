/* eslint-disable */
// =====================================================================
// HotelOps — suite de tests d'attaque de l'API (aucune dépendance)
//
// Toutes les saisies du dashboard et de l'app mobile arrivent sur ces
// endpoints : tester l'API revient à tester TOUS les champs, quel que soit
// l'écran d'origine (un attaquant n'utilise de toute façon pas l'interface).
//
// Utilisation (base LOCALE uniquement, jamais la prod) :
//   1. backend démarré :  npm run dev
//   2. PowerShell, dans D:\hotelops\backend :
//        $env:ADMIN_EMAIL="ton-admin@..."; $env:ADMIN_PASSWORD="..."
//        node tests/security/attack-suite.js
//   Option : $env:API_URL="http://localhost:3000"
//
// Sans ADMIN_EMAIL, les tests « connecté en ADMIN » sont ignorés.
// Les ids utilisés (2147480000) n'existent pas : aucune donnée réelle n'est
// modifiée ni supprimée. Un compte CLIENT de test « Pentest » est créé.
// =====================================================================

const fs = require('fs');
const path = require('path');

const BASE = (process.env.API_URL || 'http://localhost:3000').replace(/\/$/, '');
const FAKE_ID = 2147480000;

/* ----------------------------- Charges ----------------------------- */

// Doivent être REFUSÉES (4xx) avant d'atteindre la base.
const MUST_REJECT = {
  'XSS <script>': '<script>alert(document.cookie)</script>',
  'XSS img onerror': '<img src=x onerror=alert(1)>',
  'XSS svg onload': '<svg/onload=alert(1)>',
  'XSS javascript: URL': 'javascript:alert(1)',
  'XSS iframe': '<iframe src="https://evil.example"></iframe>',
  'Caractère nul': 'abc\u0000def',
  'Texte géant (20 000 car.)': 'A'.repeat(20000),
};

// Texte « bizarre » mais légitime : Prisma l'envoie en paramètre, jamais
// concaténé au SQL. Acceptable : 2xx ou 4xx. Interdit : 500, ou réponse lente
// (signe d'un pg_sleep exécuté).
const SQL_INJECTION = {
  'SQLi tautologie': "' OR '1'='1' --",
  'SQLi UNION': "' UNION SELECT email, \"passwordHash\" FROM \"User\" --",
  'SQLi requêtes empilées': "'; DROP TABLE \"User\"; --",
  'SQLi temporelle': "' || pg_sleep(5) --",
};

// Injection d'objets / confusion de types.
const TYPE_ATTACKS = {
  'Objet opérateur $ne': { $ne: null },
  'Objet opérateur $gt': { $gt: '' },
  'Tableau au lieu d’un texte': ['a', 'b'],
  'Nombre négatif': -1,
  'Entier énorme': 99999999999999999999,
  'Booléen': true,
};

const TEXT_FIELDS = [
  'name', 'title', 'description', 'code', 'comment', 'reason', 'label', 'notes',
  'note', 'message', 'caption', 'roomNumber', 'firstName', 'lastName', 'occasion',
  'preferences', 'resolutionNote', 'temporaryFixNote', 'icon', 'category', 'unit',
];

/* ----------------------------- Outils ------------------------------ */

const results = [];
const record = (ok, group, label, detail) => {
  results.push({ ok, group, label, detail: String(detail) });
  if (process.env.VERBOSE && !ok) console.log(`  ✗ [${group}] ${label} → ${detail}`);
  if (results.length % 250 === 0) console.log(`  … ${results.length} tests`);
};

async function call(method, urlPath, { token, body, headers = {}, raw } = {}) {
  // 15 s max par requête : une requête qui ne répond jamais est un échec (DoS).
  const init = { method, headers: { ...headers }, signal: AbortSignal.timeout(15000) };
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (raw !== undefined) {
    init.body = raw;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = init.headers['Content-Type'] || 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const started = Date.now();
  try {
    const response = await fetch(BASE + urlPath, init);
    const text = await response.text();
    return { status: response.status, text, headers: response.headers, ms: Date.now() - started };
  } catch (err) {
    return { status: 0, text: String(err), headers: new Headers(), ms: Date.now() - started };
  }
}

const fill = (p) => p.replace(/:[A-Za-z]+/g, String(FAKE_ID));
const isRejected = (s) => s >= 400 && s < 500;
const short = (r) => `${r.status} ${r.text.slice(0, 110).replace(/\s+/g, ' ')}`;

// [méthode, chemin, accès] — accès : public | auth (tout connecté) | staff
//   | session (connecté, coupe des sessions) | staff-session (admin, coupe des sessions)
// Les routes « session » ne reçoivent JAMAIS les attaques avec un vrai jeton :
// elles déconnecteraient le compte de test (ou tout le monde) au milieu de la suite.const ROUTES = JSON.parse(fs.readFileSync(path.join(__dirname, 'routes.json'), 'utf8'));
const ROUTES = JSON.parse(fs.readFileSync(path.join(__dirname, 'routes.json'), 'utf8'));
async function login(email, password) {
  const r = await call('POST', '/api/auth/login', { body: { email, password } });
  if (r.status !== 200) return null;
  try { return JSON.parse(r.text).data.token; } catch { return null; }
}

async function getClientToken() {
  const email = `pentest.client.${Date.now()}@example.com`;
  const password = 'PentestClient2026';
  const reg = await call('POST', '/api/auth/register', {
    // roleId=1 : tentative d'élévation de privilège, doit être ignorée
    body: { firstName: 'Pentest', lastName: 'Client', email, password, roleId: 1 },
  });
  if (reg.status !== 201) {
    record(false, 'Inscription', 'Créer le compte client de test', short(reg));
    return null;
  }
  let role = '?';
  try { role = JSON.parse(reg.text).data.role.code; } catch {}
  record(role === 'CLIENT', 'Inscription', 'roleId=1 envoyé à l’inscription est ignoré (rôle CLIENT)', `rôle obtenu : ${role}`);
  return login(email, password);
}

/* ------------------------------ Tests ------------------------------ */

async function testAuthRequired() {
  for (const [method, p, access] of ROUTES) {
    if (access === 'public') continue;
    const r = await call(method, fill(p), { body: method === 'GET' ? undefined : {} });
    record(r.status === 401, 'Accès sans connexion', `${method} ${p}`, short(r));
  }
}

async function testForgedTokens() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged = {
    'alg: none (token sans signature)': `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ userId: 1, roleCode: 'ADMIN' })}.`,
    'signature inventée': `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 1, roleCode: 'ADMIN' })}.c2lnbmF0dXJl`,
    'token géant': 'a'.repeat(5000),
    'injection dans le token': "' OR 1=1 --",
  };
  for (const [label, token] of Object.entries(forged)) {
    const r = await call('GET', '/api/auth/me', { token });
    record(r.status === 401, 'Faux tokens', label, short(r));
  }
}

async function testRoleEscalation(clientToken) {
  if (!clientToken) return;
  for (const [method, p, access] of ROUTES) {
    if (access !== 'staff' && access !== 'staff-session') continue;
        const r = await call(method, fill(p), { token: clientToken, body: method === 'GET' ? undefined : { name: 'x' } });
    record(r.status === 403, 'Client → routes du personnel', `${method} ${p}`, short(r));
  }
  for (const p of [
    '/api/services/room-service/orders/1',
    '/api/services/bookings/1',
    '/api/services/spa/bookings/1',
    '/api/services/restaurant/bookings/1',
    '/api/tickets/1',
  ]) {
    const r = await call('GET', p, { token: clientToken });
    record(r.status === 404, 'IDOR (données d’un autre client)', `GET ${p}`, short(r));
  }
  for (const p of [
    '/api/services/room-service/orders?mine=false',
    '/api/services/bookings?mine=false',
    '/api/services/spa/bookings?mine=false',
    '/api/services/restaurant/bookings?mine=false',
  ]) {
    const r = await call('GET', p, { token: clientToken });
    let foreign = 0;
    try { foreign = JSON.parse(r.text).data.items.filter((x) => x.user && x.user.firstName !== 'Pentest').length; } catch {}
    record(r.status === 200 && foreign === 0, 'IDOR (données d’un autre client)', `GET ${p}`, `${r.status}, éléments d’autres clients : ${foreign}`);
  }
}

async function testBodyPayloads(token, who) {
  if (!token) return;
 const writes = ROUTES.filter(
    ([m, , a]) => m !== 'GET' && a !== 'public' && a !== 'session' && a !== 'staff-session',
  );
    for (const [method, p] of writes) {
    for (const [label, payload] of Object.entries(MUST_REJECT)) {
      const body = Object.fromEntries(TEXT_FIELDS.map((f) => [f, payload]));
      const r = await call(method, fill(p), { token, body });
      record(isRejected(r.status), `Charges XSS / nul / taille (${who})`, `${method} ${p} — ${label}`, short(r));
    }
    for (const [label, payload] of Object.entries(SQL_INJECTION)) {
      const body = Object.fromEntries(TEXT_FIELDS.map((f) => [f, payload]));
      const r = await call(method, fill(p), { token, body });
      record(r.status !== 500 && r.status !== 0 && r.ms < 4000, `Injection SQL (${who})`, `${method} ${p} — ${label}`, `${short(r)} (${r.ms} ms)`);
    }
    for (const [label, payload] of Object.entries(TYPE_ATTACKS)) {
      const body = Object.fromEntries(TEXT_FIELDS.map((f) => [f, payload]));
      Object.assign(body, { id: payload, userId: payload, roleId: payload, price: payload });
      const r = await call(method, fill(p), { token, body });
      record(isRejected(r.status), `Types piégés (${who})`, `${method} ${p} — ${label}`, short(r));
    }
  }
}

async function testParamsAndQueries(token) {
  const idAttacks = ['1%20OR%201=1', '..%2F..%2Fetc%2Fpasswd', '-1', '0', '1e9999', '0x10', "1'--", '%00'];
  const withId = ROUTES.filter(([, p]) => /:[A-Za-z]+/.test(p) && !p.includes(':token'));
  for (const [method, p, access] of withId) {
    for (const attack of idAttacks) {
      const url = p.replace(/:[A-Za-z]+/, attack).replace(/:[A-Za-z]+/g, String(FAKE_ID));
      const r = await call(method, url, { token: access === 'public' ? undefined : token, body: method === 'GET' ? undefined : {} });
      record(isRejected(r.status), 'Paramètres d’URL piégés', `${method} ${p} (id=${decodeURIComponent(attack)})`, short(r));
    }
  }
  const tokenAttacks = ['..%2F..%2Fetc%2Fpasswd', "abc'%20OR%201=1--", '%3Cscript%3E'];
  for (const attack of tokenAttacks) {
    const r = await call('GET', `/api/public/qr/${attack}`);
    record(isRejected(r.status), 'Paramètres d’URL piégés', `GET /api/public/qr/${decodeURIComponent(attack)}`, short(r));
  }
  if (!token) return;
  const queryAttacks = [
    '/api/tickets?limit=100000000',
    '/api/tickets?sortBy=passwordHash',
    '/api/tickets?page=-5',
    '/api/tickets?search=%3Cscript%3Ealert(1)%3C/script%3E',
    '/api/tickets?statusId=1%20OR%201%3D1',
    '/api/tickets?dateFrom=not-a-date',
    '/api/services/items?limit=999999',
    '/api/services/items?search[$ne]=x',
    '/api/services/room-service/orders?limit=100000',
    '/api/services/bookings?date=2026-99-99',
    '/api/agents/recommendations?ticketId=abc',
    '/api/services/restaurant/tables/available?bookingDate=pas-une-date&startTime=25:99&partySize=-3',
  ];
  for (const q of queryAttacks) {
    const r = await call('GET', q, { token });
    record(isRejected(r.status), 'Query string piégée', q, short(r));
  }
}

async function testMalformedRequests() {
  const json = { 'Content-Type': 'application/json' };
  const cases = [
    ['JSON invalide', { raw: '{"email": "a@b.co",', headers: json }],
    ['Body de 300 Ko', { body: { email: 'a@b.co', password: 'x'.repeat(300000) } }],
    ['Pollution de prototype (__proto__)', { raw: '{"email":"a@b.co","password":"12345678","__proto__":{"isAdmin":true},"constructor":{"prototype":{"x":1}}}', headers: json }],
    ['Champ inconnu au login (isAdmin)', { body: { email: 'a@b.co', password: 'x', isAdmin: true } }],
    ['Email contenant une injection', { body: { email: "admin'--@x.com'", password: 'x' } }],
    ['Email sous forme d’objet', { body: { email: { $ne: '' }, password: { $ne: '' } } }],
  ];
  for (const [label, opts] of cases) {
    const r = await call('POST', '/api/auth/login', opts);
    record(isRejected(r.status), 'Requêtes malformées', label, short(r));
  }
  const reg = await call('POST', '/api/auth/register', {
    body: { firstName: '<img src=x onerror=alert(1)>', lastName: 'X', email: 'x@y.co', password: '12345678' },
  });
  record(isRejected(reg.status), 'Requêtes malformées', 'XSS dans le prénom à l’inscription', short(reg));
  const weak = await call('POST', '/api/auth/register', {
    body: { firstName: 'A', lastName: 'B', email: 'short@y.co', password: '123' },
  });
  record(isRejected(weak.status), 'Requêtes malformées', 'Mot de passe de moins de 8 caractères', short(weak));
}

async function testUploads(token) {
  const publicForm = (file, name) => {
    const fd = new FormData();
    fd.append('token', 'aaaaaaaaaaaaaaaa');
    fd.append('description', 'test upload piégé');
    fd.append('categoryId', '1');
    fd.append('priorityId', '1');
    fd.append('reporterType', 'ANONYMOUS');
    fd.append('files', file, name);
    return fd;
  };
  const r1 = await call('POST', '/api/public/tickets', {
    raw: publicForm(new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/png' }), 'photo.png.html'),
  });
  record(isRejected(r1.status), 'Uploads', 'Page HTML déguisée en image PNG', short(r1));
  const r2 = await call('POST', '/api/public/tickets', {
    raw: publicForm(new Blob(['MZ'], { type: 'application/x-msdownload' }), 'virus.exe'),
  });
  record(isRejected(r2.status), 'Uploads', 'Fichier exécutable .exe', short(r2));
  const fd = new FormData();
  fd.append('description', '<script>alert(1)</script>');
  const r3 = await call('POST', '/api/public/tickets', { raw: fd });
  record(isRejected(r3.status), 'Uploads', 'XSS dans un champ de formulaire multipart', short(r3));
  if (token) {
    const fd4 = new FormData();
    fd4.append('photo', new Blob(['<?php system($_GET["c"]); ?>'], { type: 'image/jpeg' }), 'shell.php');
    const r4 = await call('POST', `/api/services/items/${FAKE_ID}/photos`, { token, raw: fd4 });
    record(isRejected(r4.status), 'Uploads', 'Script PHP déguisé en JPEG', short(r4));
  }
}

async function testHeadersAndCors() {
  const r = await call('GET', '/health');
  const h = r.headers;
  record(h.get('x-content-type-options') === 'nosniff', 'En-têtes HTTP', 'X-Content-Type-Options: nosniff', h.get('x-content-type-options'));
  record(h.get('x-frame-options') === 'DENY', 'En-têtes HTTP', 'X-Frame-Options: DENY (anti-clickjacking)', h.get('x-frame-options'));
  record(!h.get('x-powered-by'), 'En-têtes HTTP', 'X-Powered-By masqué', h.get('x-powered-by'));
  record(Boolean(h.get('content-security-policy')), 'En-têtes HTTP', 'Content-Security-Policy présente', h.get('content-security-policy'));
  const c = await call('GET', '/api/public/categories', { headers: { Origin: 'https://evil.example' } });
  const acao = c.headers.get('access-control-allow-origin');
  const strict = process.env.EXPECT_PROD_CORS === 'true';
  record(strict ? acao !== 'https://evil.example' && acao !== '*' : true, 'CORS',
    strict ? 'Origine inconnue refusée' : 'Origine inconnue (ouvert en dev : normal, mettre EXPECT_PROD_CORS=true pour tester la prod)',
    `Access-Control-Allow-Origin = ${acao}`);
  for (const p of ['/uploads/..%2f..%2fpackage.json', '/uploads/.env', '/uploads/%2e%2e/%2e%2e/.env']) {
    const u = await call('GET', p);
    record(isRejected(u.status), 'Fichiers statiques', `Lecture interdite : ${p}`, short(u));
  }
}

async function testBruteForce() {
  let blocked = false;
  let tries = 0;
  for (let i = 0; i < 40; i += 1) {
    tries += 1;
    const r = await call('POST', '/api/auth/login', { body: { email: 'bruteforce@example.com', password: `mauvais-${i}` } });
    if (r.status === 429) { blocked = true; break; }
  }
  record(blocked, 'Brute force', '40 mots de passe faux → blocage 429', blocked ? `bloqué après ${tries} essais` : 'jamais bloqué');
}

/* ------------------------------ Lancement ------------------------------ */

async function main() {
  const health = await call('GET', '/health');
  if (health.status !== 200) {
    console.error(`Backend injoignable sur ${BASE} (${health.text}). Lance d'abord : npm run dev`);
    process.exit(2);
  }
  console.log(`Cible : ${BASE}\nTests en cours (1 à 3 minutes)…\n`);

  let adminToken = process.env.ADMIN_TOKEN || null;
  if (process.env.ADMIN_EMAIL) {
    adminToken = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD || '');
    if (!adminToken) console.warn('⚠ Connexion ADMIN impossible : tests ADMIN ignorés.\n');
  }
  const clientToken = process.env.CLIENT_TOKEN || (await getClientToken());

  await testHeadersAndCors();
  await testAuthRequired();
  await testForgedTokens();
  await testMalformedRequests();
  await testRoleEscalation(clientToken);
  await testParamsAndQueries(adminToken || clientToken);
  await testBodyPayloads(clientToken, 'client');
  await testBodyPayloads(adminToken, 'admin');
  await testUploads(adminToken);
  await testBruteForce(); // en dernier : déclenche le blocage anti brute-force

  const groups = new Map();
  for (const r of results) {
    const g = groups.get(r.group) || { ok: 0, ko: [] };
    if (r.ok) g.ok += 1; else g.ko.push(r);
    groups.set(r.group, g);
  }
  let failures = 0;
  for (const [name, g] of groups) {
    console.log(`${g.ko.length ? '✗' : '✓'} ${name} : ${g.ok}/${g.ok + g.ko.length}`);
    for (const k of g.ko) {
      failures += 1;
      console.log(`    ✗ ${k.label}\n      → ${k.detail}`);
    }
  }
  console.log(`\n${results.length} tests, ${failures} échec(s). Détail : tests/security/last-report.json`);
  fs.writeFileSync(path.join(__dirname, 'last-report.json'), JSON.stringify(results, null, 2));
  process.exit(failures ? 1 : 0);
}

if (require.main === module) main();
module.exports = { main };
