import { apriDocumentoR2Cliente } from './lettura-documenti-r2-clienti.js';
// Agenzia Sambati — Consultazione documentale clienti (COLLAUDO).
// Un'unica RPC protetta; nessuna interrogazione diretta alle tabelle o richiesta automatica a siti esterni.
const CATEGORIE = {
  cataloghi:'Cataloghi',
  listini:'Listini',
  schede_tecniche:'Schede tecniche',
  manuali_installazione:'Manuali di installazione',
  certificazioni:'Certificazioni',
  documentazione_commerciale:'Documentazione commerciale'
};
const PAGINA = 50;
const LIMITE_OFFSET = 10000;
const AMBITO = 'clienti_autorizzati';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function el(tag, testo = '', classe = '') {
  const nodo = document.createElement(tag);
  if (testo !== '') nodo.textContent = testo;
  if (classe) nodo.className = classe;
  return nodo;
}
function bottone(testo, azione) {
  const b = el('button',testo,'cliente-archivio-button');
  b.type = 'button';
  b.addEventListener('click',azione);
  return b;
}
function opzione(select, valore, testo) {
  const o = el('option',testo);
  o.value = valore;
  select.append(o);
}
function selettore(root, nome, etichetta) {
  const box = el('div','','cliente-archivio-campo');
  const label = el('label',etichetta);
  const select = el('select');
  select.id = nome;
  label.htmlFor = nome;
  box.append(label,select);
  root.append(box);
  return select;
}
function riga(root, etichetta, valore) {
  const p = el('p');
  p.append(el('strong',etichetta + ': '),el('span',String(valore)));
  root.append(p);
}
function urlValido(valore) {
  if (typeof valore !== 'string' || valore.length > 4096 ||
      /[\\\s\u0000-\u001f\u007f-\u009f]/.test(valore) ||
      !/^https:\/\/([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}([/?#].*)?$/.test(valore)) {
    return null;
  }
  try {
    const u = new URL(valore);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    return u.href;
  } catch { return null; }
}
function idValido(id) { return typeof id === 'string' && UUID.test(id); }
function testoValido(testo) { return typeof testo === 'string' && testo.trim().length > 0; }

// Il parametro aziendaId consente di riusare questa vista anche nella scheda della singola mandante.
export function montaArchivioDocumentiCliente({root,supabase,valida = () => true,aziendaId = null,soloMandante = false}) {
  if (aziendaId !== null && !idValido(aziendaId)) throw new Error('Filtro mandante non valido');
  const nonConfigurata = soloMandante === true && aziendaId === null;
  const area = el('div','','cliente-archivio');
  root.replaceChildren(area);
  let distrutto = false;
  let sequenza = 0;
  let inCorso = false;
  let caricamentoRiuscito = false;
  let mandanti = [];
  let offset = 0;
  let prossimoOffset = null;
  let accessoNegato = false;
  const attiva = () => !distrutto && area.isConnected && area.parentElement === root && valida();

  const strumenti = el('div','','cliente-archivio-filtri');
  area.append(strumenti);
  const filtri = el('div','','cliente-archivio-campi');
  strumenti.append(filtri);

  const azienda = aziendaId === null && !soloMandante
    ? selettore(filtri,'cliente-archivio-mandante','Azienda mandante') : null;
  const categoria = selettore(filtri,'cliente-archivio-categoria','Categoria');
  opzione(categoria,'','Tutte le categorie');
  for (const [k,v] of Object.entries(CATEGORIE)) opzione(categoria,k,v);

  const azioni = el('div','','cliente-archivio-azioni');
  strumenti.append(azioni);
    const aggiorna = bottone('Aggiorna elenco',() => {
    if (!attiva() || inCorso) return;
    carica(0);
  });
  azioni.append(aggiorna);

  const stato = el('p','','cliente-archivio-stato');
  stato.setAttribute('role','status');
  stato.setAttribute('aria-live','polite');
  area.append(stato);

  const risultati = el('div','','cliente-archivio-risultati');
  area.append(risultati);
  const nav = el('div','','cliente-archivio-paginazione');
  nav.setAttribute('aria-label','Pagine dei documenti');
  area.append(nav);

  function mostraMandanti(lista, valore = '') {
    mandanti = lista;
    if (!azienda) return;
    azienda.replaceChildren();
    opzione(azienda,'','Tutte le aziende');
    for (const m of mandanti) opzione(azienda,m.id,m.nome);
    azienda.value = mandanti.some(m=>m.id===valore) ? valore : '';
  }
  mostraMandanti([]);

  function messaggio(testo, errore = false) {
    stato.textContent = testo;
    stato.className = 'cliente-archivio-stato' + (errore?' cliente-archivio-errore':'');
    stato.setAttribute('role',errore?'alert':'status');
  }
  function aggiornaControlli() {
    if (azienda) azienda.disabled = inCorso || accessoNegato || mandanti.length === 0;
    categoria.disabled = inCorso || accessoNegato || (!nonConfigurata && !caricamentoRiuscito);
    aggiorna.disabled = nonConfigurata || inCorso;
    risultati.setAttribute('aria-busy',String(inCorso));
  }
  function leggiMandanti(lista) {
    if (!Array.isArray(lista)) throw new Error('Elenco mandanti mancante');
    const ids = new Set();
    return lista.map(m => {
      if (!idValido(m?.id) || !testoValido(m.nome) || ids.has(m.id)) {
        throw new Error('Elenco mandanti incoerente');
      }
      ids.add(m.id);
      return {id:m.id,nome:m.nome};
    });
  }
    function leggiDocumenti(lista, filtroAzienda, filtroCategoria) {

    if (!Array.isArray(lista) || lista.length > PAGINA) {
      throw new Error('Elenco documenti non valido');
    }

    const ids = new Set();

    return lista.map(d => {

      const origine = d?.origine;

      const url = origine === 'url'
        ? urlValido(d.url_ufficiale)
        : null;

      if (

        !idValido(d?.id) ||

        ids.has(d.id) ||

        !idValido(d.azienda_id) ||

        !testoValido(d.azienda) ||

        !testoValido(d.titolo) ||

        !Object.hasOwn(CATEGORIE,d.categoria) ||

        !['pubblico','clienti_autorizzati'].includes(d.visibilita) ||

        !['url','r2'].includes(origine) ||

        !Number.isSafeInteger(d.numero_versione) ||

        d.numero_versione < 1 ||

        d.numero_versione > 2147483647 ||

        (filtroAzienda !== null && d.azienda_id !== filtroAzienda) ||

        (filtroCategoria !== null && d.categoria !== filtroCategoria) ||

        (origine === 'url' && !url) ||

        (origine === 'r2' && d.url_ufficiale !== null)

      ) {

        throw new Error('Documento non conforme');

      }

      ids.add(d.id);

      // Conserva in memoria soltanto i campi necessari.

      return {

        id: d.id,

        azienda: d.azienda,

        titolo: d.titolo,

        categoria: d.categoria,

        numero_versione: d.numero_versione,

        origine,

        url

      };

    });

  }

  function mostraDocumenti(documenti, richiesta) {

    risultati.replaceChildren();

    for (const d of documenti) {

      const card = el('article','','cliente-archivio-card');

      card.append(el('h3',d.titolo));

      if (aziendaId === null) {

        riga(card,'Azienda',d.azienda);

      }

      riga(card,'Categoria',CATEGORIE[d.categoria]);

      riga(card,'Versione',d.numero_versione);

      riga(
        card,
        'Formato',
        d.origine === 'r2' ? 'PDF' : 'Collegamento URL'
      );

      const feedback = el('p','','cliente-archivio-stato');

      feedback.hidden = true;

      feedback.setAttribute('role','status');

      feedback.setAttribute('aria-live','polite');

      const apri = bottone('Apri documento',() => {

        const validaApertura = () =>

          attiva() &&

          richiesta === sequenza &&

          !inCorso &&

          apri.isConnected;

        if (!validaApertura()) return;

        if (d.origine === 'r2') {

          void apriDocumentoR2Cliente({

            supabase,

            documento: d,

            pulsante: apri,

            feedback,

            attiva: validaApertura

          });

        } else {

          // Il sito esterno viene aperto solo su azione
          // esplicita del cliente.

          window.open(
            d.url,
            '_blank',
            'noopener,noreferrer'
          );

        }

      });

      card.append(apri);

      if (d.origine === 'r2') {

        card.append(feedback);

      }

      risultati.append(card);

    }

  }
  function mostraNavigazione() {
    nav.replaceChildren();
    if (offset > 0) {
      nav.append(bottone('Precedente',() => carica(Math.max(0,offset-PAGINA))));
    }
    if (prossimoOffset !== null) {
      nav.append(bottone('Successiva',() => carica(prossimoOffset)));
    }
  }

  async function carica(nuovoOffset) {
    if (nonConfigurata || !attiva() || inCorso || !Number.isSafeInteger(nuovoOffset) ||
        nuovoOffset < 0 || nuovoOffset > LIMITE_OFFSET) return;
    const filtroAzienda = aziendaId || azienda?.value || null;
    const filtroCategoria = categoria.value || null;
    const iniziale = nuovoOffset === 0 && filtroAzienda === null && filtroCategoria === null;
    const richiesta = ++sequenza;
    const validaRichiesta = () => attiva() && richiesta === sequenza;
    const ricaricaMandanti = iniziale && azienda !== null;

    inCorso = true;
    accessoNegato = false;
    prossimoOffset = null;
    risultati.replaceChildren();
    nav.replaceChildren();
    if (ricaricaMandanti) mostraMandanti([]);
    messaggio('Caricamento documenti…');
    aggiornaControlli();

    try {
      const {data,error} = await supabase.rpc('elenca_documenti_consultabili',{
        p_ambito: AMBITO,
        p_azienda_id: filtroAzienda,
        p_categoria: filtroCategoria,
        p_limite: PAGINA,
        p_offset: nuovoOffset
      });
      if (!validaRichiesta()) return;
      if (error || !data) throw new Error('Consultazione non verificabile');

      if (data.success === false && data.motivo === 'accesso_non_autorizzato') {
        accessoNegato = true;
        caricamentoRiuscito = false;
        mostraMandanti([]);
        categoria.value = '';
        messaggio('La consultazione documentale non è autorizzata per il tuo account. Contatta l’agenzia.',true);
        return;
      }
      if (data.success !== true || data.ambito !== AMBITO ||
          typeof data.altri_risultati !== 'boolean' ||
          typeof data.limite_paginazione_raggiunto !== 'boolean') throw new Error('Risposta non conforme');

      const documenti = leggiDocumenti(data.documenti,filtroAzienda,filtroCategoria);
      const fineLimite = data.altri_risultati && nuovoOffset + PAGINA > LIMITE_OFFSET;
      const atteso = data.altri_risultati && !fineLimite ? nuovoOffset + PAGINA : null;
      if (data.prossimo_offset !== atteso || data.limite_paginazione_raggiunto !== fineLimite ||
          (data.altri_risultati && documenti.length !== PAGINA)) throw new Error('Paginazione incoerente');

      if (ricaricaMandanti) {
        const lista = leggiMandanti(data.mandanti_disponibili);
        const ids = new Set(lista.map(m=>m.id));
        if (data.documenti.some(d=>!ids.has(d.azienda_id))) throw new Error('Mandante non corrispondente');
        mostraMandanti(lista);
      } else if (data.mandanti_disponibili !== null) {
        throw new Error('Metadati non previsti');
      }

      offset = nuovoOffset;
      prossimoOffset = atteso;
      caricamentoRiuscito = true;

      mostraDocumenti(documenti,richiesta);
      if (documenti.length === 0) {
        messaggio(offset > 0
          ? 'Nessun documento disponibile in questa pagina. Torna alla pagina precedente o aggiorna l’elenco.'
          : 'Nessun documento disponibile per la selezione attuale.');
      } else {
        const s = 'Pagina ' + (Math.floor(offset/PAGINA)+1) + ' · ' +
          documenti.length + (documenti.length===1?' documento':' documenti');
        messaggio(s + (fineLimite?' · Limite di consultazione raggiunto. Restringi i filtri.':''));
      }
      mostraNavigazione();
    } catch {
      if (validaRichiesta()) {
        // Nessun dato precedente rimane visibile dopo un errore o una revoca.
        risultati.replaceChildren();
        nav.replaceChildren();
        messaggio('Non è stato possibile aggiornare i documenti. Utilizza Aggiorna elenco.',true);
        if (ricaricaMandanti) mostraMandanti([]);
      }
    } finally {
      if (validaRichiesta()) {
        inCorso = false;
        aggiornaControlli();
      }
    }
  }

  azienda?.addEventListener('change',() => {void carica(0);});
  categoria.addEventListener('change',() => {void carica(0);});
  aggiornaControlli();
  if (nonConfigurata) {
    messaggio('Documentazione non ancora disponibile per questa azienda.');
  } else {
    void carica(0);
  }

  return {
    destroy() {
      distrutto = true;
      ++sequenza;
      mandanti = [];
      if (area.parentElement === root) root.replaceChildren();
    }
  };
}
