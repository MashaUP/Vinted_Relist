// 2.8.0 — «model: Sélectionne le modèle de ton article» anche con il modello scelto
// (segnalato di nuovo dopo la 2.6.0). Il campo che Vinted controlla e' `model`: la 2.7.1
// non lo mandava mai. Forma di lettura { type, metadata, name? } e di scrittura
// { metadata, suggestion }: DEDOTTE da raine/flea (listing_edit_payload.rs), non misurate.
// Qui la validazione di Vinted e' simulata con le due forme possibili.
const fs = require('fs');
const path = require('path');
const out = []; const ok = (n, c, extra = '') => out.push(`  ${c ? 'OK  ' : 'FAIL'} ${n}${!c && extra ? ` — ${extra}` : ''}`);
const leggi = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const corpo = (t) => t.slice(t.indexOf('(() => {') + 8, t.lastIndexOf('})();'));

const messaggi = [];
const chromeFinto = {
  storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} } },
  runtime: { sendMessage: async (m) => { messaggi.push(JSON.parse(JSON.stringify(m))); return { ok: true }; } },
};
const docFinto = { createElement: () => ({ getContext: () => ({ set imageSmoothingQuality(_) {}, scale() {}, translate() {}, rotate() {}, drawImage() {} }), toBlob: (cb) => cb(new Blob([new Uint8Array(4096)], { type: 'image/jpeg' })) }) };
const bitmap = async () => ({ width: 800, height: 600, close() {} });
const VR = { uuid: () => 'u-1', settings: { deleteOld: false, order: 'safe', delayMs: 0, userId: '77', itemFormats: {}, itemRepairs: {} }, log() {}, warn() {}, sleep: async () => {} };
const win = { VR };
new Function('window', corpo(leggi('editor-logica.js').replace('(function (root) {', '(() => { const root = window;').replace(/\}\)\(typeof window[^\n]*/, '})();')))(win);
new Function('window', 'chrome', 'createImageBitmap', 'document', corpo(leggi('relist.js')))(win, chromeFinto, bitmap, docFinto);

// Vinted simulato: accetta il modello solo nella forma `accetta` ("scrittura" | "lettura" | "nessuna").
let sorgente = null; let accetta = 'scrittura'; const inviati = []; let altroErrore = null;
const rifiutoModello = () => Object.assign(new Error('model: Sélectionne le modèle de ton article'), { status: 400, campi: ['model: Sélectionne le modèle de ton article'], nomiCampi: ['model'] });
VR.api = {
  getUploadDraft: async () => JSON.parse(JSON.stringify(sorgente)),
  downloadPhoto: async () => new Blob([new Uint8Array(5000)], { type: 'image/jpeg' }),
  uploadPhoto: async () => 7001,
  createItem: async (d) => {
    inviati.push(JSON.parse(JSON.stringify(d)));
    if (altroErrore) { const e = altroErrore(d); if (e) throw e; }
    const m = d.model; const s = sorgente.model;
    const buono = accetta === 'scrittura' ? m && JSON.stringify(m.metadata) === JSON.stringify(s?.metadata) && 'suggestion' in m && !('type' in m)
      : accetta === 'lettura' ? JSON.stringify(m) === JSON.stringify(s) : false;
    if (s && !buono) throw rifiutoModello();
    return { id: 90001 };
  },
  deleteItem: async () => {},
};
const telefono = (o = {}) => ({
  id: 555, user_id: 77, title: 'iPhone 12 128 Go', description: 'Très bon état', catalog_id: 2328, brand_id: 54661, brand_dto: { id: 54661, title: 'Apple' },
  status_id: 2, price: { amount: '320.0', currency_code: 'EUR' }, currency: 'EUR', package_size_id: 1, color1_id: 1, color2_id: null,
  photos: [{ id: 1, url: 'https://images1.vinted.net/t/1.jpg' }], item_attributes: [{ code: 'condition', ids: [2] }],
  ontology_model_id: 30123, ontology_collection_id: null,
  // forma di lettura dedotta: il contenuto di metadata non e' noto, qui e' un esempio
  model: { type: 'catalog', metadata: { id: 30123, brand_id: 54661, collection_id: 812 }, name: 'iPhone 12' }, ...o,
});
const prova = async () => { inviati.length = 0; messaggi.length = 0; try { await VR.relist('555', {}, () => {}, {}); return null; } catch (e) { return e; } };

(async () => {
  // ------------------------------------------------ la causa
  sorgente = telefono(); accetta = 'scrittura';
  let e = await prova();
  ok('M1. RIPRODUZIONE: telefono con modello, Vinted vuole `model` in scrittura → pubblicato al primo invio', !e && inviati.length === 1, e?.message);
  ok('    `model` = { metadata, suggestion: null } (niente type, niente nome)', JSON.stringify(inviati[0]?.model) === JSON.stringify({ metadata: sorgente.model.metadata, suggestion: null }), JSON.stringify(inviati[0]?.model));
  ok('    ontology_model_id resta come nella 2.6', inviati[0]?.ontology_model_id === 30123);

  sorgente = telefono({ model: { type: 'other', metadata: null, name: 'Fairphone 5 (scritto a mano)' } });
  e = await prova();
  ok('M2. modello scritto a mano (type "other"): suggestion = il nome', !e && inviati[0]?.model?.suggestion === 'Fairphone 5 (scritto a mano)' && inviati[0].model.metadata === null, JSON.stringify(inviati[0]?.model));

  // ------------------------------------------------ riparazione automatica
  sorgente = telefono(); accetta = 'lettura';
  e = await prova();
  ok('M3. Vinted vuole l\'altra forma: rifiuto, un solo nuovo tentativo con il modello com\'è in lettura → pubblicato', !e && inviati.length === 2 && JSON.stringify(inviati[1].model) === JSON.stringify(sorgente.model), e?.message || inviati.length);
  const ricordo = messaggi.find((m) => m.type === 'vr:ricordaRiparazione');
  ok('    il service worker ricorda per la categoria cosa ha funzionato (solo nomi)', ricordo?.catalogId === 2328 && ricordo.formaModello === 'lettura' && ricordo.campi.join() === 'model', JSON.stringify(ricordo));
  VR.settings.itemRepairs = { 2328: { campi: ['model'], formaModello: 'lettura' } };
  e = await prova();
  ok('M4. pubblicazione successiva della stessa categoria: forma giusta subito, un solo invio', !e && inviati.length === 1, e?.message || inviati.length);
  VR.settings.itemRepairs = {};

  // forma imparata da un salvataggio vero su Vinted (onBeforeRequest)
  VR.settings.itemFormats = { 2328: { campi: ['title', 'catalog_id', 'model'], neutri: [], forme: { model: ['metadata', 'suggestion', 'source'] }, at: 1 } };
  accetta = 'scrittura';
  e = await prova();
  ok('M5. forma vista in una richiesta vera di Vinted (stessa categoria): si usa quella', !e && Object.keys(inviati[0]?.model || {}).join() === 'metadata,suggestion,source', JSON.stringify(inviati[0]?.model));
  VR.settings.itemFormats = { 1: { campi: ['model'], forme: { model: ['type'] }, at: 1 } };
  e = await prova();
  ok('    forma imparata per un\'altra categoria: non si usa', Object.keys(inviati[0]?.model || {}).join() === 'metadata,suggestion');
  VR.settings.itemFormats = {};

  // ------------------------------------------------ quando non si ripara
  sorgente = telefono(); accetta = 'nessuna';
  e = await prova();
  ok('M6. Vinted rifiuta entrambe le forme: si ferma dopo 2 invii, messaggio con cosa fare', e && inviati.length === 2 && e.modello === true && /nuovo tentativo automatico/.test(e.message), e?.message);
  const diag = messaggi.find((m) => m.type === 'vr:diagnosiModello')?.dati;
  ok('    diagnostica: struttura del modello (chiavi, tipo), niente nomi o titoli', diag?.lettura?.chiavi?.join() === 'type,metadata,name' && diag.lettura.tipo === 'catalog' && diag.lettura.metadata.join() === 'id,brand_id,collection_id' && !JSON.stringify(diag).includes('iPhone'), JSON.stringify(diag));
  sorgente = telefono({ model: null, ontology_model_id: null });
  accetta = 'scrittura';
  altroErrore = () => rifiutoModello();
  e = await prova();
  ok('M7. l\'annuncio letto non ha il modello: nessun tentativo inutile, messaggio specifico', e && inviati.length === 1 && /non lo contiene/.test(e.message), e?.message);
  ok('    diagnostica anche qui (lettura null)', messaggi.find((m) => m.type === 'vr:diagnosiModello')?.dati?.lettura === null);

  // altri campi: stesso nome o nome_id, solo se l'annuncio letto ce l'ha
  sorgente = telefono({ warranty_id: 3 });
  altroErrore = (d) => (d.warranty_id ? null : Object.assign(new Error('warranty: Indique la garantie'), { status: 400, nomiCampi: ['warranty'], campi: ['warranty: Indique la garantie'] }));
  e = await prova();
  ok('M8. campo generico (warranty → warranty_id dall\'annuncio letto): riparato, 2 invii', !e && inviati.length === 2 && inviati[1].warranty_id === 3, e?.message);
  sorgente = telefono();
  altroErrore = () => Object.assign(new Error('colour: Choisis une couleur'), { status: 400, nomiCampi: ['colour'], campi: [] });
  e = await prova();
  ok('M9. campo che l\'annuncio letto non ha: nessun valore inventato, un solo invio', e && inviati.length === 1, inviati.length);
  for (const [nome, err] of [['403', { status: 403 }], ['429', { status: 429 }], ['500 incerto', { status: 500, incerto: true }], ['rete', { rete: true, incerto: true }]]) {
    altroErrore = () => Object.assign(new Error('x'), err, { nomiCampi: ['model'] });
    e = await prova();
    ok(`M10. ${nome}: nessun nuovo tentativo`, e && inviati.length === 1, inviati.length);
  }
  altroErrore = null;

  // ------------------------------------------------ libri e altre categorie: niente cambia
  sorgente = { ...telefono(), catalog_id: 2319, ontology_model_id: null, model: null, title: 'Libro' };
  e = await prova();
  ok('M11. libro senza modello: nessun campo model aggiunto', !e && !('model' in inviati[0]), JSON.stringify(Object.keys(inviati[0] || {})));

  // ------------------------------------------------ traduzioni dei testi nuovi
  const I = require(path.join(__dirname, '..', 'src', 'i18n.js'));
  const testi = [VR.CONSIGLIO_MODELLO, VR.CONSIGLIO_SENZA_MODELLO, 'Vinted chiede model: riprovo una volta con i dati dell\'annuncio…', 'Rifiuto di Vinted riparato da solo'];
  for (const l of ['en', 'fr', 'es', 'de']) {
    I.imposta(l, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'lang', `${l}.json`), 'utf8')));
    const rimasti = testi.filter((t) => I.traduci(t) === t);
    ok(`M12. ${l}: testi nuovi tradotti`, !rimasti.length, rimasti.join(' | '));
  }

  const ko = out.filter((x) => x.includes('FAIL')).length;
  console.log(out.join('\n'));
  console.log(`${out.length - ko} OK, ${ko} FAIL`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
