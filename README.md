# Sito Memory Leakers

Sito statico (HTML, CSS, JavaScript, nessuna dipendenza da installare) del gruppo Memory Leakers.

## Provarlo in locale

```bash
python3 tools/serve.py
```

poi aprire <http://localhost:8000>. Lo script serve le pagine con gli stessi indirizzi puliti di GitHub Pages (`/glossario` invece di `/glossario.html`). Serve un server: aprendo i file direttamente il browser non carica tutto correttamente.

## Cosa modificare

| Cosa | Dove |
|---|---|
| Documenti del repository [Documenti](https://github.com/MemoryLeakersTeam/Documenti) | **nulla**: si pubblicano da soli (vedi «Pubblicazione automatica dei documenti») |
| Altri documenti, glossario, componenti, contatti | pannello admin (`/admin`) oppure a mano `data/site-data.js`; i PDF stanno in `pdf/<tappa>/<categoria>/` |
| Ore produttive | pannello admin, scheda **Ore** (vedi «Ore produttive») |
| Testi delle pagine | il file HTML della pagina (vedi «Struttura») |
| Colori e caratteri | le variabili in cima a `css/style.css` |

## Pannello admin (documenti, glossario, componenti, contatti)

Aprire `/admin` (link «Area riservata» nel footer). Serve un token personale di GitHub con permesso **Contents: Read and write** solo su questo repository (guida nella pagina stessa). Il pannello salva i cambiamenti con un commit sul ramo `main`: GitHub Pages pubblica dal ramo e il sito si aggiorna in 1–2 minuti.

- I documenti del repository Documenti compaiono da soli con l'etichetta «da Documenti». Si possono rinominare e mettere in evidenza: la sincronizzazione non sovrascrive queste scelte. Se se ne elimina uno, finisce in «Esclusi dalla pubblicazione automatica» e non viene ripubblicato finché non lo si ripristina.
- **Gli altri PDF si inseriscono a mano**: si copiano nella cartella `pdf/` del repository (per esempio `pdf/rtb/documenti-esterni/nome.pdf`, con `git` o dal sito di GitHub) e poi, dal pannello, si sceglie il file dall'elenco e lo si collega a una tappa e a una categoria. Il pannello non carica file.
- In alternativa si può indicare un link esterno.
- Il token resta nel browser di chi lo inserisce e viene inviato solo a `api.github.com`. Non condividerlo e usa una scadenza breve.
- Le tappe non hanno numeri e compaiono nell'ordine scelto dal pannello (ora Candidatura, RTB, PoC, PB): nella scheda **Documenti**, sezione «Sezioni visibili sul sito», le frecce ↑↓ cambiano l'ordine. Sempre da lì si attivano le tappe con l'avanzare delle attività: una tappa non ancora attiva compare come «Da pubblicare» e non si apre, e i suoi documenti restano salvati.
- Lo stato di una tappa si ricava da solo: è «Conclusa» quando è attiva una tappa di una revisione successiva, altrimenti è «In corso» (RTB e PoC fanno parte della stessa revisione).
- Nella scheda **Documenti** un documento si può **mettere in evidenza**: compare in cima alla tabella della sua tappa con l'etichetta «In evidenza» (casella nel modulo, oppure pulsante «In evidenza» nell'elenco).
- Nella tabella i nomi creati dalla sincronizzazione si vedono senza la data, che ha già una colonna: «Verbale interno 2026-12-01» diventa «Verbale interno». Un nome scritto o cambiato dal pannello si vede com'è.
- Ogni termine del glossario ha un link diretto, per esempio `…/glossario#capitolato`: l'identificativo nasce dal termine (o lo si fissa nel pannello) e il pulsante «Copia link» lo copia.
- Tutti i dati stanno in `data/site-data.js`: il pannello lo riscrive, ma si può anche modificare a mano (formato JSON).

## Ore produttive

La pagina pubblica `/ore` mostra le ore svolte da ciascun componente, per ruolo, per persona e ruolo (ore svolte, previste e residue) e per sprint, contro il preventivo della Dichiarazione degli impegni (651 ore, 12.865 €), e permette di scaricare un CSV per sprint da usare nel Piano di Progetto. I dati stanno in `data/ore.json`, separato da `site-data.js` così non interferisce con la sincronizzazione dei documenti.

**Regole d'uso** (da riportare anche nel Way of Working):

- Si registrano solo le **ore produttive** svolte **dal 3 novembre 2026** (aggiudicazione). **Le riunioni non sono ore produttive.**
- Ognuno registra le proprie ore **entro la fine dello sprint**, a passi di 0,5 h, col ruolo ricoperto in quel momento e l'issue su cui ha lavorato o, se l'attività non ne ha una, una nota che la descrive: il pannello non salva una registrazione senza issue e senza nota.
- Gli sprint durano due settimane e partono il 3 novembre (elenco in `data/ore.json`, modificabile se il calendario cambia).
- Le ore previste per persona e per ruolo vengono dalla Dichiarazione degli impegni: se cambiano, si aggiorna `preventivo` in `data/ore.json`.

**Registrare le ore**: nel pannello admin, scheda **Ore**. Ogni registrazione o eliminazione è un commit su `data/ore.json` che si pubblica subito, senza «Salva e pubblica»; se due persone registrano insieme il pannello rilegge il file e riprova, quindi nessuna voce va persa. Il token dà accesso al repository e non limita le ore alla propria persona: la cronologia dei commit mostra chi ha scritto cosa.

Formato di `data/ore.json`: `preventivo` (ore e tariffa per ruolo, ore per persona e ruolo, con il login GitHub come identificativo), `sprint` (`id`, `dal`, `al`) e `voci` (`id`, `persona`, `data` AAAA-MM-GG, `ruolo`, `ore`, `issue` nella forma `Repository#numero`, o più issue separate da virgole, `nota`).

## Pubblicazione automatica dei documenti

Il repository [Documenti](https://github.com/MemoryLeakersTeam/Documenti) compila i suoi `.typ` a ogni push su `main` e pubblica qui i PDF con `tools/sync_documenti.py`, che aggiorna `pdf/` e `data/site-data.js` e committa su `main` (job `pubblica` del workflow `compila-pdf.yml` di Documenti).

- Si pubblicano solo i documenti con stato «Approvato»; i verbali esterni solo quando c'è la versione firmata (`*-signed.pdf`).
- Un PDF già pubblicato viene sostituito solo quando cambia la `versione` del documento; i verbali firmati non vengono mai sostituiti né rimossi.
- Un documento già pubblicato che torna in revisione (per esempio «Verificato» dopo una modifica) resta sul sito nella sua ultima versione approvata, finché il Responsabile non lo rilascia di nuovo; si rimuove solo se il suo sorgente viene cancellato da Documenti. Il riepilogo lo elenca tra i «Mantenuti all'ultima versione approvata».
- Un documento senza metadati o con dati non validi (cartella o tappa sconosciuta, data mancante) viene saltato con un avviso nella pagina del workflow: non si pubblica e, se era già online, resta com'è. Gli altri documenti si pubblicano lo stesso.
- Un documento spostato in un'altra cartella o tappa sposta la sua voce sul sito, senza duplicarla.
- Percorsi e nomi: `Candidatura/Verbali_interni/2026-10-13.typ` → `pdf/candidatura/verbali_interni/2026-10-13.pdf`, «Verbale interno 2026-10-13». Le categorie: `Verbali_interni` → Verbali interni, `Verbali_esterni` → Verbali esterni, `Generali` → Generale, `Diario_di_bordo` → Diapositive.
- Le voci pubblicate così hanno i campi `sorgente` e `versione`; le voci senza `sorgente` (inserite a mano) non vengono mai toccate.

Per provarlo in locale con i PDF compilati da Documenti (`bash Scripts/compila.sh` crea `pdf/` lì):

```bash
python3 tools/sync_documenti.py ../Documenti/pdf --dry-run   # mostra cosa cambierebbe
```

## Controlli

```bash
python3 tools/check_links.py             # link interni, ancore e PDF indicati nei dati
python3 tools/check_links.py --external  # controlla anche i link esterni
```

Lo stesso controllo (senza `--external`) gira alla fine di ogni sincronizzazione con Documenti.

## Struttura

- `index.html`, `glossario.html`, `ore.html`, `gruppo.html`, `404.html`, `admin.html`: pagine (online hanno indirizzi puliti: `/`, `/glossario`, `/ore`, `/gruppo`, `/admin`)
- `chi-siamo.html`, `contatti.html`: vecchi indirizzi, portano a `/gruppo`
- `pdf/`: i PDF pubblicati
- `css/`, `js/`: stile e script (`js/head.js` disegna la testa che ruota nella home)
- `fonts/`: IBM Plex Sans e IBM Plex Mono, ospitati da noi (licenza OFL, vedi `OFL-IBM-Plex.txt`)
- `img/`: logo, cioè chip e nome in un solo disegno (`logo-bianco.svg` sul verde, `logo-verde.svg` sul bianco), blocco sgretolato, icone e immagine di anteprima social. `favicon-512.png` serve per le immagini del profilo
- `assets/`, `tools/`, `logo/`: modello 3D della testa, strumenti e logo originale, non usati dalle pagine

## Testa della home

`js/head.js` disegna la testa a rete accanto al titolo. Gira da sola e si ferma con il pulsante «Ferma»; parte ferma per chi nel sistema ha scelto di ridurre le animazioni. Fino a 960 px di larghezza non compare e `js/head-data.js` non si scarica.

Per rigenerare i dati della testa:

```bash
python3 tools/build_head_graph.py 900   # numero di nodi
```

Richiede `numpy` e `scipy`. Legge `assets/LeePerrySmith.glb` e scrive `js/head-data.js`.

## Crediti

- Font: IBM Plex, © IBM Corp., licenza SIL OFL 1.1.
- Modello 3D della testa: [Lee Perry-Smith](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/LeePerrySmith) (Infinite Realities), licenza [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). La citazione è nel piè di pagina della home e va mantenuta.
