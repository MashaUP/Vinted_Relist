// Popup 2.0: viste, coda, notifiche, salute, aggiornamenti, impostazioni.
const fs = require('fs');
const { JSDOM } = require('jsdom');
const SRC = require('path').join(__dirname, '..', '..', 'src/');
let pass = 0, fail = 0;
const ok = (n, c) => { console.log(`  ${c ? 'OK  ' : 'FAIL'} ${n}`); c ? pass++ : fail++; };
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const CHANGELOG = '# Changelog\n\n## 2.0.0 · Popup nuovo (17 ottobre 2026)\n- **Popup** a schede\n- Download delle foto\n\n## 1.9.0 · Editor\n- Ritaglio\n';

const LINKS = fs.readFileSync(SRC + '../links.json', 'utf8');
// Uno zip minimo (intestazione PK\x03\x04) e la sua impronta, per «Scarica lo zip».
const ZIP_FINTO = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('contenuto dello zip di prova')]);
const SHA_FINTO = require('crypto').createHash('sha256').update(ZIP_FINTO).digest('hex');

async function apri(store, { hash = '', session = {}, versioneRemota = null, statoRemoto = 200, inScheda = false,
  linkRemoto = null, statoLink = 404, linksPacchetto = LINKS, zip = null, schedeVinted = [], provaScheda = null, disco = '2.0.0', workerBuild = '2.0.0' } = {}) {
  const sorgente = fs.readFileSync(SRC + 'popup.html', 'utf8');
  // Gli script nell'ordine dell'HTML: un file aggiunto alla pagina entra anche nel test.
  const script = [...sorgente.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  const html = sorgente.replace(/<script[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: `chrome-extension://abc/src/popup.html${hash}` });
  const w = dom.window;
  const ascoltatori = [];
  const messaggi = [];
  const schede = [];
  const scaricati = [];
  const richieste = [];
  const richiesteLink = [];
  const errori = [];
  w.addEventListener('error', (e) => errori.push(e.message));
  let ricaricata = false;
  const schedeRicaricate = [];
  w.chrome = {
    storage: {
      local: {
        get: async (k) => {
          if (k === null || k === undefined) return JSON.parse(JSON.stringify(store));
          if (typeof k === 'string') return { [k]: store[k] };
          if (Array.isArray(k)) { const o = {}; for (const x of k) o[x] = store[x]; return o; }
          const o = {}; for (const [a, b] of Object.entries(k)) o[a] = a in store ? store[a] : b; return o;
        },
        set: async (o) => {
          const changes = {};
          for (const [k, v] of Object.entries(o)) { changes[k] = { oldValue: store[k], newValue: v }; store[k] = v; }
          ascoltatori.forEach((f) => f(changes, 'local'));
        },
        remove: async (k) => { const changes = { [k]: { oldValue: store[k] } }; delete store[k]; ascoltatori.forEach((f) => f(changes, 'local')); },
      },
      session: { get: async (k) => ({ [k]: session[k] }) },
      onChanged: { addListener: (f) => ascoltatori.push(f) },
    },
    runtime: {
      getManifest: () => ({ version: '2.0.0' }),
      getURL: (p) => `chrome-extension://abc/${p}`,
      sendMessage: async (m) => { messaggi.push(m); if (m.type === 'vr:versione') return workerBuild === 'muto' ? undefined : { ok: true, build: workerBuild }; return { ok: true }; },
      reload: () => { ricaricata = true; },
    },
    tabs: { reload: async (id) => { schedeRicaricate.push(id); }, query: async () => schedeVinted, sendMessage: async (id, m) => { if (typeof provaScheda === 'function') return provaScheda(id, m); throw new Error('Could not establish connection. Receiving end does not exist.'); }, create: async (o) => schede.push(o.url), getCurrent: async () => (inScheda ? { id: 1 } : undefined) },
    downloads: { download: async (o) => { scaricati.push(o); return 1; } },
  };
  w.fetch = async function (url) {
    richieste.push(url);
    if (url.endsWith('CHANGELOG.md')) return { ok: true, text: async () => CHANGELOG };
    if (url.startsWith('chrome-extension://abc/manifest.json')) return { ok: true, json: async () => ({ version: disco }) };
    if (url === 'chrome-extension://abc/links.json') return { ok: true, status: 200, text: async () => linksPacchetto };
    if (/^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/links\.json$/.test(url)) {
      richiesteLink.push({ url, opzioni: arguments[1] });
      if (statoLink === 'rete') throw new TypeError('Failed to fetch');
      return { ok: statoLink === 200, status: statoLink, text: async () => (typeof linkRemoto === 'string' ? linkRemoto : JSON.stringify(linkRemoto)) };
    }
    if (/\.zip$/.test(url)) {
      // 2.7.0: lo zip dell'aggiornamento si legge in memoria prima di salvarlo
      const z = zip || { stato: 200, bytes: ZIP_FINTO };
      if (z.stato === 'rete') throw new TypeError('Failed to fetch');
      return { ok: z.stato === 200, status: z.stato, arrayBuffer: async () => Uint8Array.from(z.bytes).buffer };
    }
    return { ok: statoRemoto === 200, status: statoRemoto, text: async () => JSON.stringify(versioneRemota) };
  };
  if (!w.crypto?.subtle) Object.defineProperty(w, 'crypto', { value: require('crypto').webcrypto });
  let appunti = '';
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { appunti = t; } } });
  w.close = () => {};
  for (const f of script) w.eval(fs.readFileSync(SRC + f, 'utf8'));
  await tick(50);
  const d = w.document;
  return {
    w, d, store, messaggi, schede, scaricati, richieste, richiesteLink, errori, ascoltatori,
    appunti: () => appunti, ricaricata: () => ricaricata, schedeRicaricate,
    btn: (testo, radice = d) => [...radice.querySelectorAll('button')].find((b) => b.textContent.trim() === testo),
    tab: (nome) => d.querySelector(`.tab[data-tab="${nome}"]`),
    cambia: async (input, valore) => {
      if (input.type === 'checkbox') input.checked = valore; else input.value = valore;
      input.dispatchEvent(new w.Event('input'));
      input.dispatchEvent(new w.Event('change'));
      await tick();
    },
  };
}

const EVENTI = [
  { id: 'a', at: Date.now() - 120000, kind: 'error', title: 'Ripubblicazione fallita', text: 'Vinted ha rifiutato', itemId: '55', queue: null, read: false },
  { id: 'b', at: Date.now() - 3600000 * 3, kind: 'end', title: 'Coda finita', text: '3 ripubblicati', itemId: null, queue: 1700, read: false },
  { id: 'c', at: Date.now() - 86400000 * 3, kind: 'ok', title: 'Ripubblicato', text: '', itemId: null, queue: null, read: true },
];

(async () => {
  // ---------------------------------------------------------------- coda vuota
  let p = await apri({ userId: '129315368', vintedOrigin: 'https://www.vinted.it' });
  let a = p.d.querySelector('#queueCard a.btn');
  ok('coda vuota: bottone verso il tuo armadio', a.href === 'https://www.vinted.it/member/129315368' && /Apri armadio/.test(a.textContent));
  ok('Home visibile all’apertura', !p.d.getElementById('view-home').hidden && p.d.getElementById('view-salute').hidden);
  ok('versione in testa', p.d.getElementById('version').textContent === 'v2.0.0');
  const kofi = [...p.d.querySelectorAll('a[href="https://ko-fi.com/mashaup"]')];
  ok('link Ko-fi presente (home e impostazioni)', kofi.length === 2 && kofi.every((k) => k.rel.includes('noopener')));

  p = await apri({ vintedOrigin: 'https://www.vinted.fr' });
  a = p.d.querySelector('#queueCard a.btn');
  ok('senza id: «Apri Vinted» sul dominio visitato', a.href === 'https://www.vinted.fr/' && a.textContent === 'Apri Vinted');
  await p.w.chrome.storage.local.set({ userId: '42' });
  a = p.d.querySelector('#queueCard a.btn');
  ok('id arrivato col popup aperto: link aggiornato', a.href === 'https://www.vinted.fr/member/42');
  await tick(10);
  ok('profilo arrivato: lo stato torna «Pronto»', p.d.getElementById('healthText').textContent === 'Pronto');

  // ------------------------------------------------------------- coda in corso
  const items = Array.from({ length: 12 }, (_, i) => ({ id: String(100 + i), title: `Articolo ${i}`, status: i < 2 ? 'done' : i === 2 ? 'error' : 'pending', thumb: i === 3 ? 'https://images1.vinted.net/t/x.webp' : null }));
  // coda salvata da una 2.0 (con l'indice): il popup la legge nel modello nuovo
  p = await apri({ userId: '1', vrQueue: { running: true, state: 'working', index: 3, items, startedAt: 1700 } },
    { session: { vrQueueStep: { itemId: '103', step: 'Carico le foto 2 di 5', fase: 'preparazione' } } });
  const card = p.d.getElementById('queueCard');
  ok('anello 3/12', card.querySelector('.ring span').textContent === '3/12');
  ok('chip «In corso» e passo corrente', /In corso/.test(card.textContent) && /Carico le foto 2 di 5/.test(card.textContent));
  ok('articolo corrente con miniatura del CDN', card.querySelector('.current img')?.getAttribute('src') === 'https://images1.vinted.net/t/x.webp');
  ok('contatori: 2 completati, 1 fallito, 9 rimanenti', [...card.querySelectorAll('.counters b')].map((b) => b.textContent).join() === '2,1,0,9');
  ok('in lavorazione niente «Salta»: c\'è «Annulla operazione»', !p.btn('Salta il prossimo') && p.btn('Annulla operazione') && !p.btn('Annulla operazione').disabled);
  p.btn('Pausa').click(); p.btn('Annulla operazione').click(); p.btn('Interrompi').click(); await tick();
  ok('Pausa/Annulla/Interrompi mandano i comandi', p.messaggi.map((m) => m.type).filter((t) => t !== 'vr:versione').join() === 'vr:queuePause,vr:queueCancelCurrent,vr:queueStop');
  p.btn('Gestisci coda').click(); await tick();
  ok('«Gestisci coda» apre il menu nella dashboard', p.messaggi.at(-1).type === 'vr:openPage' && p.messaggi.at(-1).pagina === 'src/dashboard.html#coda');
  p.ascoltatori.forEach((f) => f({ vrQueueStep: { newValue: { itemId: '103', step: 'Pubblico…', fase: 'invio' } } }, 'session')); await tick();
  ok('richiesta già partita: «Annulla operazione» spento con il motivo', p.btn('Annulla operazione').disabled && /già partita/.test(p.btn('Annulla operazione').title));

  // a riposo: si vede il prossimo e si può saltarlo
  const riposo = items.map((x) => ({ ...x, status: x.status === 'pending' && x.id === '103' ? 'pending' : x.status }));
  p = await apri({ userId: '1', vrQueue: { v: 3, running: true, state: 'waiting', nextAt: Date.now() + 60000, items: riposo, startedAt: 1700, log: [] } });
  ok('a riposo: prossimo articolo e «Salta il prossimo»', /Prossimo · ID 103/.test(p.d.getElementById('queueCard').textContent) && p.btn('Salta il prossimo'));
  ok('salute: un fallito chiede attenzione, con cosa fare', /Attenzione richiesta/.test(p.d.getElementById('queueCard').textContent) && /riprova/.test(p.d.getElementById('queueCard').textContent));
  p = await apri({ userId: '1', vrQueue: { v: 3, running: true, state: 'paused', pausaAuto: true, motivoPausa: '3 esiti negativi di fila', items: riposo, startedAt: 1700, log: [] } });
  ok('fermata da sola: titolo e motivo', /Coda fermata da sola/.test(p.d.getElementById('queueCard').textContent) && /3 esiti negativi/.test(p.d.getElementById('queueCard').textContent));
  p = await apri({ userId: '1', vrQueue: { running: true, state: 'working', index: 3, items, startedAt: 1700 } });

  // miniatura da un dominio estraneo: ignorata
  items[3].thumb = 'https://evil.example/x.png';
  await p.w.chrome.storage.local.set({ vrQueue: { running: true, state: 'working', index: 3, items, startedAt: 1700 } });
  ok('miniature solo dal CDN di Vinted', !p.d.getElementById('queueCard').querySelector('.current img'));

  // ------------------------------------------------------------ coda conclusa
  const fine = [
    { id: '1', title: 'Giacca', status: 'done' },
    { id: '2', title: 'Libro', status: 'error', error: 'Vinted ha rifiutato: prezzo' },
    { id: '3', title: 'DVD', status: 'verify', error: 'Esito incerto' },
  ];
  p = await apri({ userId: '1', vrQueue: { running: false, finishedAt: 2, startedAt: 1700, index: 3, items: fine } });
  ok('coda finita: 2 da guardare', /Coda finita: 2 da guardare/.test(p.d.getElementById('queueCard').textContent));
  ok('problemi elencati con il motivo', p.d.querySelectorAll('.problems li').length === 2 && /prezzo/.test(p.d.querySelector('.problems').textContent));
  p.btn('È stato pubblicato').click(); await tick();
  ok('risolvere un «da verificare»', JSON.stringify(p.messaggi.at(-1)) === JSON.stringify({ type: 'vr:queueResolve', itemId: '3', pubblicato: true, queue: 1700 }));
  p.btn('Riprova i falliti (1)').click(); await tick();
  ok('riprova solo i falliti', p.messaggi.at(-1).type === 'vr:queueRetry');
  p.btn('Dettagli').click(); await tick();
  ok('dettagli: dashboard sulla coda giusta', p.messaggi.at(-1).type === 'vr:openPage' && p.messaggi.at(-1).pagina === 'src/dashboard.html#coda-1700');
  ok('stato estensione: da controllare', /Da controllare: coda/.test(p.d.getElementById('healthText').textContent) && !p.d.getElementById('healthBadge').hidden);

  // ---------------------------------------------------------------- notifiche
  p = await apri({ userId: '1', vrEvents: JSON.parse(JSON.stringify(EVENTI)) });
  const badge = p.d.getElementById('unreadBadge');
  ok('badge: 2 non lette, rosso per l’errore', !badge.hidden && badge.textContent === '2' && badge.classList.contains('problem'));
  p.tab('notifiche').click(); await tick();
  ok('scheda notifiche: tre eventi', p.d.querySelectorAll('.event').length === 3);
  ok('aperta la scheda, segnate lette', p.messaggi.some((m) => m.type === 'vr:eventsRead'));
  ok('tempo relativo', /2 min fa/.test(p.d.querySelector('.event-time').textContent));
  p.btn('Problemi').click();
  ok('filtro problemi', p.d.querySelectorAll('.event').length === 1);
  p.btn('Tutte').click();
  p.d.querySelectorAll('.event')[1].click(); await tick();
  ok('clic su evento di coda: dashboard', p.messaggi.at(-1).pagina === 'src/dashboard.html#coda-1700');
  p.d.querySelectorAll('.event')[0].click(); await tick();
  ok('clic su evento di articolo: annuncio', p.schede.at(-1) === 'https://www.vinted.it/items/55');
  p.btn('Svuota').click(); await tick();
  ok('svuota', p.store.vrEvents.length === 0 && !p.d.querySelector('.event') && !p.d.getElementById('eventsEmpty').hidden);

  // hash: notifica di sistema → popup.html#notifiche
  p = await apri({ vrEvents: JSON.parse(JSON.stringify(EVENTI)) }, { hash: '#notifiche' });
  ok('#notifiche apre la vista giusta', !p.d.getElementById('view-notifiche').hidden);

  // ------------------------------------------------------------------ salute
  p = await apri({ userId: '129315368', vintedOrigin: 'https://www.vinted.it', colorMap: { 1: 'Nero' }, delayMs: 1500,
    vrQueue: { running: false, finishedAt: 2, startedAt: 1700, items: [{ id: '9', title: 'Mail mario@example.com', status: 'error', error: 'token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abc' }] } },
  { session: { vrTokens: { 'https://www.vinted.it': { csrf: 'SEGRETO-CSRF-123' } } }, schedeVinted: [{ id: 7, url: 'https://www.vinted.it/member/1', active: true }], provaScheda: () => ({ ok: true, fonte: 'richieste', origine: 'https://www.vinted.it' }) });
  p.tab('salute').click(); await tick(20);
  const checks = p.d.getElementById('checks').textContent;
  ok('controlli elencati', p.d.querySelectorAll('#checks li').length === 9);
  ok('2.7.0: riga «Richieste di Vinted»', /Richieste di Vinted/.test(checks));
  ok('sessione pronta (prova dalla scheda) ma token mai mostrato', /pronta su vinted\.it: token letto dalle richieste di Vinted/.test(checks) && !/SEGRETO/.test(p.d.body.innerHTML));
  // 2.7.1: la riga «Sessione» dice lo stato vero della scheda, non solo se un token è stato visto
  const rigaSessione = async (opz) => {
    const q = await apri({ userId: '1' }, opz);
    q.tab('salute').click(); await tick(20);
    const li = [...q.d.querySelectorAll('#checks li')].find((x) => /Sessione/.test(x.textContent));
    return { testo: li?.textContent || '', classe: li?.querySelector('.dot')?.className || '' };
  };
  const scheda = [{ id: 3, url: 'https://www.vinted.fr/catalog', active: true }];
  let rs = await rigaSessione({ schedeVinted: [] });
  ok('S1. nessuna scheda di Vinted: lo dice, non «ok»', /nessuna scheda di Vinted aperta/.test(rs.testo) && !/\bok\b/.test(rs.classe), rs.testo + ' ' + rs.classe);
  rs = await rigaSessione({ schedeVinted: scheda, provaScheda: () => ({ ok: true, fonte: 'pagina', origine: 'https://www.vinted.fr' }) });
  ok('S2. token letto dalla pagina su vinted.fr: «pronta su vinted.fr»', /pronta su vinted\.fr: token letto dalla pagina aperta/.test(rs.testo) && /\bok\b/.test(rs.classe), rs.testo);
  rs = await rigaSessione({ schedeVinted: scheda, provaScheda: () => ({ ok: false, categoria: 'non-nella-pagina', origine: 'https://www.vinted.fr' }) });
  ok('S3. profilo e cookie ci sono ma il token non è nella pagina: «da verificare», non «pronta»', /da verificare su vinted\.fr/.test(rs.testo) && !/pronta/.test(rs.testo), rs.testo);
  rs = await rigaSessione({ schedeVinted: scheda, provaScheda: () => ({ ok: false, categoria: 'non-nella-pagina' }), session: { vrSessione: { 'https://www.vinted.fr': { esito: 'errore', categoria: 'token-assente', at: Date.now() } } } });
  ok('S4. ultimo invio fallito per token assente: «non pronta», manda la diagnostica', /non pronta su vinted\.fr: token di sessione non trovato/.test(rs.testo) && /warn/.test(rs.classe), rs.testo + ' ' + rs.classe);
  rs = await rigaSessione({ schedeVinted: scheda, provaScheda: () => ({ ok: false, categoria: 'non-nella-pagina' }), session: { vrSessione: { 'https://www.vinted.fr': { esito: 'ok', fonte: 'pagina-pubblicazione', at: Date.now() } } } });
  ok('S5. letto prima dalla pagina di pubblicazione: «pronta», con la fonte', /pronta su vinted\.fr: token letto dalla pagina di pubblicazione/.test(rs.testo), rs.testo);
  rs = await rigaSessione({ schedeVinted: scheda, provaScheda: () => ({ ok: false, categoria: 'scollegata' }) });
  ok('S6. scheda con il codice vecchio: «ricaricala (F5)»', /codice di prima dell'aggiornamento: ricaricala/.test(rs.testo), rs.testo);
  rs = await rigaSessione({ schedeVinted: scheda });
  ok('S7. scheda che non risponde: lo dice', /non risponde/.test(rs.testo), rs.testo);
  rs = await rigaSessione({ schedeVinted: [{ id: 1, url: 'https://www.vinted.it/x', active: false }, { id: 2, url: 'https://www.vinted.fr/y', active: true }], provaScheda: (id) => (id === 2 ? { ok: true, fonte: 'pagina' } : { ok: false, categoria: 'non-nella-pagina' }) });
  ok('S8. si prova la scheda attiva (vinted.fr), non la prima a caso', /pronta su vinted\.fr/.test(rs.testo), rs.testo);
  ok('changelog incluso nel pacchetto', /2\.0\.0 · Popup nuovo/.test(p.d.getElementById('changelog').textContent) && /Popup a schede/.test(p.d.getElementById('changelog').textContent));
  p.btn('Prepara la diagnostica').click(); await tick(20);
  const diag = p.d.getElementById('diagText').value;
  ok('diagnostica: anteprima prima di copiare', !p.d.getElementById('diagBox').hidden && /Vinted Relist 2\.0\.0/.test(diag));
  ok('diagnostica senza segreti, id, email né titoli', !/SEGRETO|129315368|mario@example|eyJhbGci/.test(diag) && /\[token\]/.test(diag) && !/Mail/.test(diag));
  ok('diagnostica senza dati appresi', !/colorMap|Nero/.test(diag) && /delayMs: 1500/.test(diag));
  ok('2.7.0: righe informative con «--», non «ok»', /\n {2}-- Colori conosciuti:/.test(diag) || /\n {2}-- Formato foto:/.test(diag), diag.split('Controlli:')[1]?.slice(0, 400));
  p.btn('Copia diagnostica').click(); await tick();
  ok('copiata negli appunti', p.appunti() === diag);

  // ----------------------------------------------------------- aggiornamenti
  p = await apri({ vrQueue: { running: true, state: 'working', index: 0, items: [{ id: '1', title: 'x', status: 'pending' }] } },
    { versioneRemota: { version: '2.1.0', date: '2026-11-01', zip: 'Vinted_Relist-2.1.0.zip', notes: ['Novità A', '<b>x</b>'] } });
  p.tab('salute').click(); await tick(10);
  p.btn('Cerca aggiornamento').click(); await tick(20);
  ok('chiede version.json al repository predefinito', p.richieste.includes('https://raw.githubusercontent.com/MashaUP/Vinted_Relist/main/version.json'));
  ok('aggiornamento disponibile', /Disponibile la 2\.1\.0 \(hai la 2\.0\.0\)/.test(p.d.getElementById('updateResult').textContent) && !p.d.getElementById('updateAvailable').hidden);
  ok('note mostrate come testo, non HTML', p.d.querySelectorAll('#updateNotes li').length === 2 && !p.d.querySelector('#updateNotes b'));
  p.btn('Scarica lo zip').click(); await tick(20);
  const zipUrl = 'https://raw.githubusercontent.com/MashaUP/Vinted_Relist/main/Vinted_Relist-2.1.0.zip';
  ok('2.7.0: lo zip si legge da raw e si salva in Download › Vinted Relist', p.richieste.includes(zipUrl) && p.scaricati.at(-1)?.url === zipUrl && p.scaricati.at(-1)?.filename === 'Vinted Relist/Vinted_Relist-2.1.0.zip', JSON.stringify(p.scaricati.at(-1)));
  ok('   senza sha256 in version.json: salvato ma «senza verifica», detto chiaro', /senza verifica/.test(p.d.getElementById('downloadResult').textContent) && !p.d.getElementById('downloadResult').hidden);
  ok('installazione bloccata con un articolo in pubblicazione', p.btn('Installa l\'aggiornamento').disabled && /in pubblicazione/.test(p.d.getElementById('reloadWarn').textContent));
  const prima = p.richieste.length;
  p.btn('Cerca aggiornamento').click(); await tick(20);
  ok('un controllo al minuto: niente seconda richiesta', p.richieste.length === prima && /tra un minuto/.test(p.d.getElementById('updateResult').textContent));
  await p.w.chrome.storage.local.set({ vrQueue: { running: true, state: 'paused', index: 0, items: [{ id: '1', title: 'x', status: 'pending' }] } });
  ok('in pausa si può installare, con avviso', !p.btn('Installa l\'aggiornamento').disabled && /interrotta/.test(p.d.getElementById('reloadWarn').textContent));
  p.btn('Installa l\'aggiornamento').click();
  ok('installa = ricarica dei file locali', p.ricaricata());

  // 2.8.0: riquadro «Installa l'aggiornamento» (aggiorna-ui.js)
  const riquadro = (q) => { const b = q.d.getElementById('installBox'); return { visibile: !b.hidden, testo: b.textContent, bottone: b.querySelector('button') }; };
  let q = await apri({});
  ok('I1. tutto allineato: nessun riquadro', !riquadro(q).visibile);
  q = await apri({}, { disco: '2.1.0' });
  let r = riquadro(q);
  ok('I2. zip nuovo estratto nella cartella: «Installa l\'aggiornamento», con le due versioni', r.visibile && /Vinted Relist 2\.1\.0, in uso c'è ancora la 2\.0\.0/.test(r.testo) && r.bottone?.textContent === "Installa l'aggiornamento", r.testo);
  r.bottone.click(); await tick();
  ok('    clic: l\'estensione si ricarica (codice della cartella)', q.ricaricata());
  q = await apri({}, { workerBuild: '1.9.0' });
  r = riquadro(q);
  ok('I3. service worker rimasto al codice vecchio: «aggiornamento a metà», Ricarica l\'estensione', r.visibile && /Aggiornamento a metà: il service worker usa ancora il codice 1\.9\.0/.test(r.testo) && r.bottone?.textContent === "Ricarica l'estensione", r.testo);
  q = await apri({}, { workerBuild: 'muto' });
  ok('I4. service worker che non risponde: lo dice', /non risponde/.test(riquadro(q).testo), riquadro(q).testo);
  q = await apri({}, { schedeVinted: [{ id: 5, url: 'https://www.vinted.fr/member/1', status: 'complete' }, { id: 6, url: 'https://www.vinted.it/x', status: 'complete' }, { id: 7, url: 'https://www.vinted.de/x', status: 'loading' }],
    provaScheda: (id, m) => (m.type === 'vr:ping' ? (id === 5 ? { build: '1.9.0' } : id === 6 ? { build: '2.0.0' } : null) : { ok: true }) });
  r = riquadro(q);
  ok('I5. una scheda con il codice di prima (le altre aggiornate o in caricamento): «Ricarica la scheda di Vinted»', r.visibile && /Una scheda di Vinted ha il codice di prima/.test(r.testo) && r.bottone?.textContent === 'Ricarica la scheda di Vinted', r.testo);
  r.bottone.click(); await tick(20);
  ok('    clic: si ricarica solo quella scheda', q.schedeRicaricate.join() === '5', q.schedeRicaricate.join());
  q = await apri({}, { schedeVinted: [{ id: 8, url: 'https://www.vinted.fr/a', status: 'complete' }] });
  ok('I6. scheda che non risponde (content script scollegato dopo la ricarica): conta come vecchia', /Una scheda di Vinted/.test(riquadro(q).testo));
  q = await apri({ vrQueue: { running: true, state: 'working', items: [{ id: '1', status: 'working' }] } }, { disco: '2.1.0' });
  r = riquadro(q);
  ok('I7. articolo in pubblicazione: bottone fermo e spiegato', r.bottone?.disabled === true && /in pubblicazione proprio ora/.test(r.testo), r.testo);
  q = await apri({ vrQueue: { running: true, state: 'waiting', items: [{ id: '1', status: 'pending' }] } }, { disco: '2.1.0' });
  r = riquadro(q);
  ok('    coda in attesa: si può, con l\'avviso «interrotta»', r.bottone?.disabled === false && /risulterà «interrotta»/.test(r.testo), r.testo);

  // 2.7.0: verifica dello SHA-256 prima di salvare
  const conImpronta = (sha) => ({ version: '2.1.0', zip: 'Vinted_Relist-2.1.0.zip', sha256: sha, notes: ['x'] });
  const prova = async (opz) => {
    const q = await apri({}, opz);
    q.tab('salute').click(); await tick(10);
    q.btn('Cerca aggiornamento').click(); await tick(20);
    q.btn('Scarica lo zip').click(); await tick(30);
    return { q, testo: q.d.getElementById('downloadResult').textContent, salvati: q.scaricati.filter((x) => /\.zip$/.test(x.url)).length };
  };
  let z = await prova({ versioneRemota: conImpronta(SHA_FINTO) });
  ok('Z1. impronta giusta: «verificato (SHA-256)» e salvato', /verificato \(SHA-256\)/.test(z.testo) && z.salvati === 1 && z.q.d.getElementById('downloadResult').classList.contains('ok'), z.testo);
  z = await prova({ versioneRemota: conImpronta('0'.repeat(64)) });
  ok('Z2. impronta diversa: non salvato, spiegato', z.salvati === 0 && /non corrisponde all'impronta SHA-256/.test(z.testo) && z.q.d.getElementById('downloadResult').classList.contains('error'), z.testo);
  z = await prova({ versioneRemota: conImpronta(SHA_FINTO), zip: { stato: 200, bytes: Buffer.from('<html>errore</html>') } });
  ok('Z3. non è uno zip (pagina d\'errore): non salvato', z.salvati === 0 && /non è uno zip/.test(z.testo), z.testo);
  z = await prova({ versioneRemota: conImpronta(SHA_FINTO), zip: { stato: 404 } });
  ok('Z4. zip mancante (404): non salvato, rimanda alle release', z.salvati === 0 && /pagina delle release/.test(z.testo), z.testo);
  z = await prova({ versioneRemota: conImpronta(SHA_FINTO), zip: { stato: 'rete' } });
  ok('Z5. rete assente: non salvato, spiegato', z.salvati === 0 && /non è raggiungibile/.test(z.testo), z.testo);
  ok('Z6. il pulsante torna attivo dopo l\'errore', !z.q.btn('Scarica lo zip').disabled);

  p = await apri({ updateRepo: 'MashaUP/Altro' }, { statoRemoto: 404 });
  p.tab('salute').click(); await tick(10);
  p.btn('Cerca aggiornamento').click(); await tick(20);
  ok('repository personalizzato', p.richieste.includes('https://raw.githubusercontent.com/MashaUP/Altro/main/version.json'));
  ok('404: spiega privato o nome sbagliato', /version\.json non trovato/.test(p.d.getElementById('updateResult').textContent));

  p = await apri({}, { versioneRemota: { version: '2.0.0' } });
  p.tab('salute').click(); await tick(10);
  p.btn('Cerca aggiornamento').click(); await tick(20);
  ok('già aggiornata', /Hai l'ultima versione/.test(p.d.getElementById('updateResult').textContent) && p.d.getElementById('updateAvailable').hidden);

  // ------------------------------------------------------------ impostazioni
  p = await apri({ delayMs: 1200, deleteOld: true });
  p.d.getElementById('openSettings').click();
  ok('ingranaggio apre le impostazioni', !p.d.getElementById('view-impostazioni').hidden && p.d.getElementById('headTitle').textContent === 'Impostazioni');
  const campo = (k) => p.d.querySelector(`[data-key="${k}"]`);
  ok('valori caricati', campo('delayMs').value === '1200' && campo('deleteOld').checked);
  await p.cambia(campo('delayMs'), '100');
  ok('pausa troppo bassa: errore e non salvata', p.store.delayMs === 1200 && /300/.test(p.d.querySelector('#err-delayMs').textContent) && campo('delayMs').getAttribute('aria-invalid') === 'true');
  await p.cambia(campo('delayMs'), '800');
  ok('valore corretto salvato come numero', p.store.delayMs === 800 && p.d.querySelector('#err-delayMs').hidden);
  await p.cambia(campo('peakWindows'), '22:00-01:00');
  ok('fascia a cavallo della mezzanotte rifiutata', p.store.peakWindows === undefined && /mezzanotte/.test(p.d.querySelector('#err-peakWindows').textContent));
  await p.cambia(campo('peakWindows'), ' 9:00-12:00 ,18:00-21:30');
  ok('fasce valide normalizzate', p.store.peakWindows === '9:00-12:00, 18:00-21:30' && campo('peakWindows').value === '9:00-12:00, 18:00-21:30');
  await p.cambia(campo('deleteOld'), false);
  ok('interruttore salvato', p.store.deleteOld === false && /Salvato/.test(p.d.getElementById('savedFlag').textContent));
  await p.cambia(campo('updateRepo'), 'https://github.com/x');
  ok('repository non valido rifiutato', p.store.updateRepo === undefined);
  await p.cambia(campo('autoRuleDays'), '61');
  ok('giorni fuori intervallo rifiutati', p.store.autoRuleDays === undefined);

  p.store.colorMap = { 1: 'Nero' }; p.store.userId = '7';
  p.btn('Esporta').click(); await tick(10);
  const file = p.scaricati.at(-1);
  const json = JSON.parse(decodeURIComponent(file.url.split(',')[1]));
  ok('backup: file JSON nella cartella dell’estensione', /^Vinted Relist\/vinted-relist-impostazioni-\d{4}-\d{2}-\d{2}\.json$/.test(file.filename));
  ok('backup: solo impostazioni, niente dati appresi o id', json.impostazioni.delayMs === 800 && !('colorMap' in json.impostazioni) && !('userId' in json.impostazioni));

  p.btn('Importa…').click(); await tick();
  ok('importa dal popup: apre la scheda (il selettore chiuderebbe il popup)', p.messaggi.at(-1)?.pagina === 'src/popup.html#impostazioni');

  ok('backup: niente cache dei link', !('vrLinks' in json.impostazioni));
  ok('nessun errore JavaScript', !p.errori.length);

  // ------------------------------------------------------------- link del progetto
  const vis = (q) => q.d.querySelectorAll('[data-link]:not([hidden])');
  const chip = (q, id) => q.d.querySelector(`.link-chip[data-link="${id}"]`);
  const elencoIds = (q) => [...q.d.querySelectorAll('[data-link-elenco] .link-item')].map((x) => x.dataset.linkId);
  const remota = (links, revision = 2, extra = {}) => ({ schemaVersion: 1, project: 'vinted-relist', revision, links, ...extra });
  const DISCORD2 = 'https://discord.gg/NuovoInvito';

  p = await apri({});
  ok('L1. GitHub e Discord nel piede dal links.json del pacchetto', chip(p, 'github').href === 'https://github.com/MashaUP/Vinted_Relist' && chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx' && !chip(p, 'github').hidden);
  ok('    etichette dal file, aperti in una scheda nuova senza referrer', chip(p, 'github').textContent.trim() === 'GitHub' && chip(p, 'discord').title && [...vis(p)].every((x) => x.target === '_blank' && /noopener/.test(x.rel) && /noreferrer/.test(x.rel)));
  ok('    nessun link visibile senza destinazione, nessun href vuoto o «#»', [...vis(p)].every((x) => /^https:\/\//.test(x.getAttribute('href'))) && !p.d.querySelector('a[href=""], a[href="#"]'));
  ok('    raggiungibili da tastiera (veri link con href)', chip(p, 'github').tabIndex === 0 && chip(p, 'discord').tabIndex === 0);
  ok('    icone decorative nascoste ai lettori di schermo', [...p.d.querySelectorAll('.link-chip svg')].every((x) => x.getAttribute('aria-hidden') === 'true') && p.d.querySelectorAll('.link-chip svg').length === 2);
  ok('L2. Salute: elenco del progetto senza doppioni di Ko-fi', elencoIds(p).join() === 'github,discord,documentation,bugs,ideas,changelog');
  ok('    nessun URL duplicato nell\'HTML del popup', !/https:\/\/(github\.com|discord|ko-fi)/.test(fs.readFileSync(SRC + 'popup.html', 'utf8')));
  ok('    remoto non ancora pubblicato (404): una riga discreta, nessuna notifica', /versione installata/.test(p.d.getElementById('linksState').textContent) && /non ancora pubblicato/.test(p.d.getElementById('linksState').textContent) && !p.messaggi.some((m) => /notif/i.test(m.type || '')));
  const richiesta = p.richiesteLink[0];
  ok('    richiesta: raw del ramo main, senza credenziali, senza cache del browser', richiesta.url === 'https://raw.githubusercontent.com/MashaUP/Vinted_Relist/main/links.json' && richiesta.opzioni.credentials === 'omit' && richiesta.opzioni.cache === 'no-store' && !JSON.stringify(richiesta.opzioni).match(/cookie|token|authorization/i));

  p = await apri({}, { statoLink: 200, linkRemoto: remota({ discord: { url: DISCORD2, enabled: true } }) });
  ok('L3. remoto valido: Discord cambia senza una nuova versione', chip(p, 'discord').href === DISCORD2 && chip(p, 'github').href === 'https://github.com/MashaUP/Vinted_Relist');
  ok('    etichetta mancante nel remoto: resta quella del pacchetto', chip(p, 'discord').textContent.trim() === 'Discord');
  ok('    salvato in cache con revisione e repository', p.store.vrLinks.cache.revision === 2 && p.store.vrLinks.cache.repo === 'MashaUP/Vinted_Relist' && p.store.vrLinks.okAt > 0);
  ok('    stato: «aggiornati dal progetto»', /aggiornati dal progetto/.test(p.d.getElementById('linksState').textContent));
  const cacheValida = JSON.parse(JSON.stringify(p.store.vrLinks));

  const dueMinutiFa = Date.now() - 120e3;
  p = await apri({ vrLinks: { ...cacheValida, okAt: dueMinutiFa, tentativoAt: dueMinutiFa } }, { statoLink: 200, linkRemoto: remota({ discord: { url: 'https://discord.gg/Altro' } }) });
  ok('L4. cache fresca: nessuna richiesta prima di 12 ore', p.richiesteLink.length === 0 && chip(p, 'discord').href === DISCORD2);
  p.btn('Cerca aggiornamento').click(); await tick(50);
  ok('    «Cerca aggiornamento» rinnova anche i link', p.richiesteLink.length === 1 && chip(p, 'discord').href === 'https://discord.gg/Altro');
  p.btn('Cerca aggiornamento').click(); await tick(50);
  ok('    ma non più di una volta al minuto', p.richiesteLink.length === 1);

  const vecchia = { ...cacheValida, okAt: Date.now() - 13 * 3600e3, tentativoAt: Date.now() - 13 * 3600e3 };
  p = await apri({ vrLinks: vecchia }, { statoLink: 200, linkRemoto: '{"schemaVersion": 1, "links": {' });
  ok('L5. JSON remoto rotto: restano i link in cache, la cache non si tocca', chip(p, 'discord').href === DISCORD2 && p.store.vrLinks.cache.revision === 2 && /non è un JSON valido/.test(p.store.vrLinks.errore));
  ok('    lo dice una volta, senza allarmi', /Ultimo controllo non riuscito/.test(p.d.getElementById('linksState').textContent));

  p = await apri({ vrLinks: vecchia }, { statoLink: 'rete' });
  ok('L6. offline: link dalla cache, nessun errore', chip(p, 'discord').href === DISCORD2 && /rete non raggiungibile/.test(p.store.vrLinks.errore) && !p.errori.length);
  ok('    il popup funziona lo stesso (coda e salute)', p.d.getElementById('queueCard').childElementCount > 0);

  p = await apri({}, { statoLink: 200, linkRemoto: remota({ discord: { url: 'x', enabled: true } }, 2, { schemaVersion: 2 }) });
  ok('L7. schema più nuovo: ignorato, restano i predefiniti', chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx' && !p.store.vrLinks.cache && /più recente/.test(p.store.vrLinks.errore));

  p = await apri({}, { statoLink: 200, linkRemoto: remota({ discord: { enabled: false } }) });
  ok('L8. Discord spento dal remoto: sparisce ovunque, senza href', chip(p, 'discord').hidden && !chip(p, 'discord').hasAttribute('href') && !elencoIds(p).includes('discord'));

  p = await apri({}, { statoLink: 200, linkRemoto: remota({ discord: { url: 'javascript:alert(1)' }, github: { url: 'https://evil.example/x' }, bugs: { url: 'https://github.com/MashaUP/Vinted_Relist/issues' } }) });
  ok('L9. protocolli e siti non consentiti scartati voce per voce', chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx' && chip(p, 'github').href === 'https://github.com/MashaUP/Vinted_Relist');
  ok('    le voci valide dello stesso file si applicano', p.d.querySelector('[data-link-id="bugs"]').href === 'https://github.com/MashaUP/Vinted_Relist/issues' && p.store.vrLinks.cache.scartati.length === 2);
  ok('    nessun javascript: nella pagina', !p.d.querySelector('a[href^="javascript"]'));

  p = await apri({}, { statoLink: 200, linkRemoto: remota({ discord: { url: DISCORD2 } }, 0) });
  ok('L10. remoto più vecchio del pacchetto (revision): ignorato', chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx' && /più vecchio/.test(p.store.vrLinks.errore));

  p = await apri({ vrLinks: { ...cacheValida, cache: { ...cacheValida.cache, revision: 0 } } });
  ok('L11. cache più vecchia del pacchetto installato: vince il pacchetto', chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx');

  p = await apri({ updateRepo: 'altro/Fork' });
  ok('L12. repository personalizzato: i link si leggono da lì', p.richiesteLink[0].url === 'https://raw.githubusercontent.com/altro/Fork/main/links.json');
  p = await apri({ updateRepo: 'altro/Fork', vrLinks: cacheValida });
  ok('    la cache di un altro repository non si usa', chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx');

  p = await apri({}, { linksPacchetto: '{rotto' });
  ok('L13. links.json del pacchetto rotto: link nascosti, niente crash', vis(p).length === 0 && !p.errori.length && p.d.getElementById('queueCard').childElementCount > 0);
  p = await apri({}, { statoLink: 200, linkRemoto: { schemaVersion: 1, project: 'altro-progetto', revision: 5, links: { discord: { url: DISCORD2 } } } });
  ok('L14. file di un altro progetto rifiutato', chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx' && /altro progetto/.test(p.store.vrLinks.errore));
  p = await apri({ linksRemote: false, vrLinks: cacheValida }, { statoLink: 200, linkRemoto: remota({ discord: { url: 'https://discord.gg/Altro' } }) });
  ok('L15. aggiornamento spento: nessuna richiesta, solo i link installati', p.richiesteLink.length === 0 && chip(p, 'discord').href === 'https://discord.gg/EPsbQCuAkx' && /spento/.test(p.d.getElementById('linksState').textContent));
  p.btn('Cerca aggiornamento').click(); await tick(50);
  ok('    nemmeno con «Cerca aggiornamento»', p.richiesteLink.length === 0);
  const interruttore = p.d.querySelector('[data-key="linksRemote"]');
  ok('    l\'interruttore è in Avanzate e rispecchia il valore', interruttore && interruttore.checked === false);
  await p.cambia(interruttore, true); await tick(30);
  ok('    riacceso: torna la cache valida senza riaprire il popup', p.store.linksRemote === true && chip(p, 'discord').href === DISCORD2);
  ok('nessun errore JavaScript nei test dei link', !p.errori.length);
  console.log(`\n${pass} OK, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
