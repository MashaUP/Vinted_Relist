# Osservazioni sul sito di Vinted

Cosa si sa della struttura di Vinted che l'estensione usa, con la data e la fonte. **Misurato** =
visto sul sito vero; **dedotto** = da codice di terzi o da ipotesi, da confermare. Quando Vinted
cambia qualcosa, aggiungere una riga qui e nel CHANGELOG.

| Data | Cosa | Stato | Fonte |
|---|---|---|---|
| 2026-10 | `GET /api/v2/item_upload/items/:id` e `POST /api/v2/photos`, forma della bozza | misurato | sviluppo 2.0–2.4 |
| 2026-11 | Id dell'account nel cookie `v_uid` (HttpOnly) | misurato | sviluppo 2.3 |
| 2026-11-20 | `raw.githubusercontent.com` risponde con `Access-Control-Allow-Origin: *`; il redirect di `github.com/…/raw/HEAD` no | misurato | `curl` (2.7.0) |
| 2026-11-25 | Su vinted.fr, profilo e cookie `v_uid` visti ma nessun token CSRF nelle richieste viste dal service worker | misurato da un utente | diagnostica della segnalazione (2.7.0) |
| 2026-11-27 | Token CSRF nei dati di Next.js negli `<script>`, con virgolette precedute da `\`: `\"CSRF_TOKEN\":\"<uuid>\"` | dedotto | `Vintrack-Vinted-Monitor` (`client.go`, espressione `CSRF_TOKEN\\?":\s*\\?"…`), `vinted_scraper` (marcatore `CSRF_TOKEN`, valore UUID) |
| 2026-12-01 | Rifiuto della pubblicazione di un telefono con `errors[].field = "model"` («Sélectionne le modèle de ton article») anche con il modello scelto | misurato da un utente | evento nella diagnostica (2.7.1) |
| 2026-12-01 | In lettura (`GET /api/v2/item_upload/items/:id`) `model` è `{ type, metadata, name? }`; in scrittura `{ metadata, suggestion }`, con `suggestion` = nome se `type` è `"other"` | dedotto | `raine/flea` (`listing_edit_payload.rs`, `project_model`) |
| 2026-12-01 | Altri progetti copiano `model` così com'è in lettura, insieme a `ontology_model_id` e `ontology_collection_id` | dedotto | `James-Smart/vintimated`, `g1ampy/Bumpline` (`content.js`) |
| 2026-11-27 | `/items/new` di chi non è connesso rimanda a una pagina d'accesso o registrazione (`/member/signup/…`) | dedotto | ipotesi, usata solo per scegliere il messaggio |

## Da misurare

Sulla pagina del proprio armadio, da loggati, nella console (F12) — non mostra il token:

```js
(() => { const h = document.documentElement.innerHTML; return { meta: !!document.querySelector('meta[name="csrf-token"]'), nextData: !!document.getElementById('__NEXT_DATA__'), conBarra: /CSRF_TOKEN\\+":\\+"[^"\\]{16,}/.test(h), senzaBarra: /"CSRF_TOKEN"\s*:\s*"[^"\\]{16,}"/.test(h) }; })()
```

Su un annuncio di telefono, da loggati, nella console (F12) — mostra solo la struttura del modello, nessun valore:

```js
(async () => { const id = location.pathname.match(/items\/(\d+)/)?.[1]; const r = await fetch(`/api/v2/item_upload/items/${id}`, { credentials: 'include', headers: { accept: 'application/json' } }); const it = (await r.json()).item || {}; const m = it.model; return { stato: r.status, categoria: it.catalog_id, model: m && typeof m === 'object' ? { chiavi: Object.keys(m), tipo: m.type, metadata: m.metadata && typeof m.metadata === 'object' ? Object.keys(m.metadata) : m.metadata } : m, ontologia: { modello: it.ontology_model_id != null, serie: it.ontology_collection_id != null } }; })()
```
