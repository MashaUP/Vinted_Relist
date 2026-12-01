// 2.8.0 — Service worker e logica pura: versione per «aggiornamento a metà», stato
// dell'installazione, riparazioni ricordate per categoria, struttura del modello
// all'ultimo rifiuto, forma del modello imparata dalle richieste vere di Vinted.
const fs = require('fs');
const path = require('path');
const out = []; const ok = (n, c, extra = '') => out.push(`  ${c ? 'OK  ' : 'FAIL'} ${n}${!c && extra ? ` — ${extra}` : ''}`);
const RADICE = path.join(__dirname, '..');
const V = require(path.join(RADICE, 'src', 'versione.js'));

// ------------------------------------------------ logica pura
let s = V.statoInstallazione({ caricata: '2.7.1', disco: '2.8.0', worker: '2.7.1' });
ok('1. cartella con la 2.8.0, in uso la 2.7.1: «Installa l\'aggiornamento» (prima del worker)', s.tipo === 'cartella-nuova' && s.azione === 'estensione' && s.bottone === "Installa l'aggiornamento");
s = V.statoInstallazione({ caricata: '2.8.0', disco: '2.7.1' });
ok('2. cartella con una versione più vecchia: «Ricarica l\'estensione»', s.tipo === 'cartella-diversa' && s.bottone === "Ricarica l'estensione");
ok('3. worker al codice vecchio / muto', V.statoInstallazione({ caricata: '2.8.0', disco: '2.8.0', worker: '2.7.1' }).tipo === 'worker-vecchio' && V.statoInstallazione({ caricata: '2.8.0', worker: null }).tipo === 'worker-muto');
ok('4. schede vecchie dopo l\'estensione: singolare e plurale', V.statoInstallazione({ caricata: '2.8.0', disco: '2.8.0', worker: '2.8.0', schedeVecchie: 1 }).bottone === 'Ricarica la scheda di Vinted' && /^3 schede/.test(V.statoInstallazione({ caricata: '2.8.0', schedeVecchie: 3 }).testo));
ok('5. tutto allineato, o disco non leggibile: nessun problema', V.statoInstallazione({ caricata: '2.8.0', disco: '2.8.0', worker: '2.8.0' }).tipo === 'ok' && V.statoInstallazione({ caricata: '2.8.0', disco: null, worker: '2.8.0' }).tipo === 'ok');
ok('6. blocco: in pubblicazione fermo, coda in attesa avviso, niente coda niente', V.bloccoRicarica({ running: true, state: 'working' }).bloccato && !V.bloccoRicarica({ running: true, state: 'waiting' }).bloccato && /interrotta/.test(V.bloccoRicarica({ running: true, state: 'waiting' }).testo) && V.bloccoRicarica(null).testo === '');
const testo = V.costruisciDiagnostica({ versione: '2.8.0', modello: [{ at: 1764600000000, catalogo: '2328', lettura: { chiavi: ['type', 'metadata', 'name'], tipo: 'catalog', metadata: ['id', 'brand_id'] }, ontologia: { modello: true }, inviato: ['metadata', 'suggestion'], forma: 'dedotta', riparazione: ['model'] }] });
ok('7. diagnostica copiabile: sezione «Modello» con la sola struttura', /Modello \(ultimi rifiuti di Vinted, solo struttura\):/.test(testo) && /categoria 2328 · letto: chiavi type,metadata,name, tipo catalog, metadata id,brand_id · ontologia: sì · inviato: metadata,suggestion · forma: dedotta · riprovato con: model/.test(testo), testo);
ok('   senza rifiuti: nessuna sezione', !/Modello/.test(V.costruisciDiagnostica({ versione: '2.8.0' })));

// ------------------------------------------------ service worker
let store = {};
const L = { message: [], before: [] };
const cp = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const area = (dati) => ({
  get: async (k) => {
    if (k === null || k === undefined) return cp(dati());
    if (typeof k === 'string') return { [k]: cp(dati()[k]) };
    if (Array.isArray(k)) { const o = {}; for (const x of k) o[x] = cp(dati()[x]); return o; }
    const o = {}; for (const [a, b] of Object.entries(k || {})) o[a] = a in dati() ? cp(dati()[a]) : b; return o;
  },
  set: async (o) => { Object.assign(dati(), cp(o)); },
  remove: async (k) => { [].concat(k).forEach((x) => delete dati()[x]); },
});
let sessione = {};
global.chrome = {
  storage: { local: area(() => store), session: area(() => sessione), onChanged: { addListener() {} } },
  alarms: { create() {}, clear() {}, get: async () => undefined, getAll: async () => [], onAlarm: { addListener() {} } },
  idle: { queryState: async () => 'active' },
  tabs: { query: async () => [], get: async (id) => ({ id }), sendMessage: async () => ({}) },
  permissions: { getAll: async () => ({ permissions: [] }), contains: async () => true },
  action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  runtime: { onMessage: { addListener: (f) => L.message.push(f) }, getURL: (p) => p, getManifest: () => ({ version: '2.8.0', permissions: [], host_permissions: [] }),
    onStartup: { addListener() {} }, onInstalled: { addListener() {} } },
  webRequest: { onSendHeaders: { addListener() {} }, onBeforeRequest: { addListener: (f, filtro) => L.before.push({ f, filtro }) } },
};
require(path.join(__dirname, 'sw-stubs.js'))(global.chrome);
eval(fs.readFileSync(path.join(RADICE, 'background.js'), 'utf8'));
const invia = (msg, sender = {}) => new Promise((res) => { for (const f of L.message) if (f(msg, sender, res)) return; res(null); });
const calma = () => new Promise((res) => setTimeout(res, 30));

(async () => {
  let r = await invia({ type: 'vr:versione' });
  ok('8. vr:versione: il BUILD del service worker', r?.ok && r.build === JSON.parse(fs.readFileSync(path.join(RADICE, 'manifest.json'), 'utf8')).version, JSON.stringify(r));

  // forma imparata da un salvataggio vero su Vinted
  const annuncio = L.before.find((x) => x.filtro.urls.some((u) => u.includes('item_upload/items')));
  const corpo = { item: { id: 9, catalog_id: 2328, title: 'iPhone 12 di Mario', model: { metadata: { id: 30123, extra: 'x' }, suggestion: null }, brand_id: 54661 }, parcel: null };
  annuncio.f({ method: 'PUT', requestBody: { raw: [{ bytes: new TextEncoder().encode(JSON.stringify(corpo)).buffer }] } });
  await calma();
  ok('9. salvataggio vero di un telefono: forma del modello imparata per la categoria (solo chiavi)', JSON.stringify(store.itemFormats?.['2328']?.forme) === JSON.stringify({ model: ['metadata', 'suggestion'] }), JSON.stringify(store.itemFormats?.['2328']));
  ok('   nel formato per categoria nessun valore (niente id del modello, niente titolo)', !JSON.stringify(store.itemFormats).includes('30123') && !JSON.stringify(store.itemFormats).includes('Mario'));

  // riparazione ricordata
  r = await invia({ type: 'vr:ricordaRiparazione', catalogId: 2328, campi: ['model', 'warranty_id', '<script>'], formaModello: 'lettura' });
  ok('10. riparazione ricordata per la categoria: campi validi e forma', r?.ok && store.itemRepairs?.['2328']?.campi.join() === 'model,warranty_id' && store.itemRepairs['2328'].formaModello === 'lettura', JSON.stringify(store.itemRepairs));
  await invia({ type: 'vr:ricordaRiparazione', catalogId: 2328, campi: ['size_id'], formaModello: null });
  ok('    una seconda riparazione si somma e non cancella la forma', store.itemRepairs['2328'].campi.join() === 'model,warranty_id,size_id' && store.itemRepairs['2328'].formaModello === 'lettura');
  r = await invia({ type: 'vr:ricordaRiparazione', catalogId: 'abc', campi: ['model'] });
  ok('    categoria non valida: rifiutata', r?.ok === false);
  ok('    evento in Notifiche «Rifiuto di Vinted riparato da solo»', (store.vrEvents || []).some((e) => e.title === 'Rifiuto di Vinted riparato da solo' && /Categoria 2328/.test(e.text)));

  // struttura del modello all'ultimo rifiuto
  await invia({ type: 'vr:diagnosiModello', dati: { catalogo: 2328, lettura: { chiavi: ['type', 'metadata', 'name'], tipo: 'catalog', metadata: ['id'] }, ontologia: { modello: 30123 }, inviato: ['metadata', 'suggestion'], forma: 'dedotta', riparazione: ['model'], nome: 'iPhone 12 Pro Max', titolo: 'telefono di Mario' } });
  const d = store.vrDiagnosiModello?.[0];
  ok('11. diagnosi del modello salvata: solo campi ammessi, niente nomi o titoli', d?.catalogo === '2328' && d.lettura.chiavi.join() === 'type,metadata,name' && d.ontologia.modello === true && !JSON.stringify(store.vrDiagnosiModello).match(/iPhone|Mario|30123/), JSON.stringify(d));
  for (let i = 0; i < 7; i++) await invia({ type: 'vr:diagnosiModello', dati: { catalogo: i } });
  ok('    al massimo 5', store.vrDiagnosiModello.length === 5);

  // report completo
  const rep = await invia({ type: 'vr:diagnosi' });
  ok('12. report: blocco «modello» con rifiuti, riparazioni e forme imparate', rep?.modello?.ultimiRifiuti?.length === 5 && rep.modello.riparazioni.some((x) => x.catalogo === '2328' && x.formaModello === 'lettura') && rep.modello.formeImparate.some((x) => x.catalogo === '2328'), JSON.stringify(rep?.modello).slice(0, 300));

  const ko = out.filter((x) => x.includes('FAIL')).length;
  console.log(out.join('\n'));
  console.log(`${out.length - ko} OK, ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
