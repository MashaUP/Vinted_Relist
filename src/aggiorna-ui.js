/**
 * 2.8.0 — Riquadro «Installa l'aggiornamento», nel popup e nella dashboard.
 *
 * Compare da solo quando c'e' qualcosa da ricaricare (Versione.statoInstallazione):
 *  - hai estratto lo zip nuovo nella cartella, ma l'estensione usa ancora il codice di prima;
 *  - il service worker e' rimasto al codice vecchio, o non risponde;
 *  - schede di Vinted aperte prima dell'aggiornamento (codice vecchio o scollegato).
 * Un bottone fa la cosa giusta: chrome.runtime.reload() per l'estensione,
 * chrome.tabs.reload() per le schede. Niente arriva da Internet: il codice e'
 * quello della cartella. Se un articolo si sta pubblicando, il bottone aspetta.
 * Si ricontrolla quando la pagina torna in primo piano e ogni 30 secondi.
 */
(function (root) {
  const V = root.Versione;
  const SITI = ["it","fr","es","de","co.uk","com","be","nl","at","pt","pl","cz","sk","lt","lu","ro","hu"].map((d) => `https://www.vinted.${d}/*`);
  const conTimeout = (p, ms, riserva) => Promise.race([p, new Promise((res) => setTimeout(() => res(riserva), ms))]);

  async function versioneSuDisco() {
    try {
      const r = await fetch(`${chrome.runtime.getURL("manifest.json")}?t=${Date.now()}`, { cache: "no-store" });
      return String((await r.json()).version || "") || null;
    } catch {
      return null;
    }
  }

  async function versioneWorker() {
    try {
      const r = await conTimeout(chrome.runtime.sendMessage({ type: "vr:versione" }), 4000, null);
      return r?.build || null;
    } catch {
      return null;
    }
  }

  /** Schede di Vinted con il codice di prima: rispondono con un altro BUILD, o non rispondono (scollegate). */
  async function schedeVecchie(caricata) {
    let tabs = [];
    try { tabs = await chrome.tabs.query({ url: SITI }); } catch { return []; }
    const vecchie = [];
    for (const t of tabs) {
      if (t.discarded || t.status === "loading") continue;   // scaricata o in caricamento: si sapra' dopo
      let r = null;
      try { r = await conTimeout(chrome.tabs.sendMessage(t.id, { type: "vr:ping" }), 1500, null); } catch { r = null; }
      if (!r?.build || r.build !== caricata) vecchie.push(t.id);
    }
    return vecchie;
  }

  async function stato() {
    const caricata = chrome.runtime.getManifest().version;
    const [disco, worker] = await Promise.all([versioneSuDisco(), versioneWorker()]);
    const prima = V.statoInstallazione({ caricata, disco, worker });
    if (prima.tipo !== "ok") return { ...prima, schede: [] };
    const schede = await schedeVecchie(caricata);
    return { ...V.statoInstallazione({ caricata, disco, worker, schedeVecchie: schede.length }), schede };
  }

  async function codaAttuale() {
    try { return (await chrome.storage.local.get("vrQueue")).vrQueue || null; } catch { return null; }
  }

  function monta(box, { ogniMs = 30_000 } = {}) {
    if (!box || !V?.statoInstallazione) return null;
    let ultimo = null;
    async function controlla() {
      const s = await stato();
      const coda = await codaAttuale();
      const blocco = V.bloccoRicarica(coda);
      const firma = JSON.stringify([s.tipo, s.testo, blocco.testo, blocco.bloccato, s.schede]);
      if (firma === ultimo) return s;
      ultimo = firma;
      box.replaceChildren();
      box.hidden = s.tipo === "ok";
      if (s.tipo === "ok") return s;
      const testo = document.createElement("p");
      testo.className = "install-text";
      testo.textContent = s.testo;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-primary install-btn";
      b.textContent = s.bottone;
      b.disabled = blocco.bloccato;
      b.addEventListener("click", async () => {
        b.disabled = true;
        if (s.azione === "estensione") {
          // Il codice nuovo e' quello che hai estratto nella cartella: niente arriva da Internet.
          chrome.runtime.reload();
          return;
        }
        for (const id of s.schede) { try { await chrome.tabs.reload(id); } catch { /* chiusa nel frattempo */ } }
        ultimo = null;
        setTimeout(controlla, 3000);
      });
      box.append(testo, b);
      if (blocco.testo) {
        const nota = document.createElement("p");
        nota.className = "install-note";
        nota.textContent = blocco.testo;
        box.append(nota);
      }
      return s;
    }
    controlla();
    root.addEventListener?.("focus", controlla);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) controlla(); });
    const timer = setInterval(controlla, ogniMs);
    return { controlla, ferma: () => clearInterval(timer) };
  }

  const api = { monta, stato, versioneSuDisco, versioneWorker, schedeVecchie, SITI };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AggiornaUI = api;
})(typeof window !== "undefined" ? window : globalThis);
