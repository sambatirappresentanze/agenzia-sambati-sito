import { supabase } from './supabase.js';

const SETTORI = Object.freeze({
  edilizia: 'Edilizia',
  impiantistica: 'Impiantistica',
  fonti_rinnovabili: 'Fonti rinnovabili'
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Riquadri storici, non sono anagrafiche e non conferiscono accesso documentale.
const TEMPORANEE = Object.freeze({
  'scrigno': {nome:'Scrigno',settore:'edilizia',descrizione:'Sistemi per porte e soluzioni per gli spazi interni.'},
  'isolex': {nome:'Isolex',settore:'edilizia',descrizione:'Soluzioni e sistemi per il settore edile.'},
  'maxa': {nome:'Maxa',settore:'impiantistica',descrizione:'Soluzioni per climatizzazione e sistemi a pompa di calore.'},
  'zehnder': {nome:'Zehnder',settore:'impiantistica',descrizione:'Soluzioni per ventilazione e comfort indoor.'},
  'sunerg': {nome:'Sunerg',settore:'fonti_rinnovabili',descrizione:'Soluzioni per il solare termico e il fotovoltaico.'},
  'western-co': {nome:'Western Co',settore:'fonti_rinnovabili',descrizione:'Tecnologie per energia solare e sistemi di accumulo.'}
});
const normalizza = nome => nome.toLowerCase().replace(/[^a-z0-9]/g,'');
const linkMandante = id => 'mandante-cliente.html?id=' + encodeURIComponent(id);

function el(tag, testo = '', classe = '') {
  const nodo = document.createElement(tag);
  if (testo) nodo.textContent = testo;
  if (classe) nodo.className = classe;
  return nodo;
}
function idValido(id) { return typeof id === 'string' && UUID.test(id); }
function messaggio(nodo,testo,errore = false) {
  nodo.textContent = testo;
  nodo.setAttribute('role', errore ? 'alert' : 'status');
}

async function leggiMandanti(aziendaId) {
  const {data,error} = await supabase.rpc('elenca_mandanti_area_clienti',{
    p_azienda_id: aziendaId
  });
  if (data?.success === false && data.motivo === 'accesso_non_autorizzato') {
    throw new Error('accesso_non_autorizzato');
  }
  if (error || data?.success !== true || !Array.isArray(data.mandanti)) {
    throw new Error('risposta_non_valida');
  }
  const ids = new Set();
  const mandanti = data.mandanti.map(m => {
    if (!idValido(m?.id) || ids.has(m.id) ||
        typeof m.nome !== 'string' || !m.nome.trim() || m.nome.length > 512 ||
        !Array.isArray(m.settori) || !m.settori.length ||
        new Set(m.settori).size !== m.settori.length ||
        m.settori.some(s => !Object.hasOwn(SETTORI,s)) ||
        (aziendaId !== null && m.id !== aziendaId)) {
      throw new Error('risposta_non_valida');
    }
    ids.add(m.id);
    return {
  id: m.id,
  nome: m.nome,
  settori: m.settori,
  descrizione: typeof m.descrizione === 'string'
    ? m.descrizione
    : ''
};
  });
  let occupati = [];
  if (aziendaId === null) {
    occupati = data.riquadri_predefiniti_occupati;
    if (!Array.isArray(occupati) || new Set(occupati).size !== occupati.length ||
        occupati.some(s => !Object.hasOwn(TEMPORANEE,s))) {
      throw new Error('risposta_non_valida');
    }
  } else if (data.riquadri_predefiniti_occupati !== null || mandanti.length > 1) {
    throw new Error('risposta_non_valida');
  }
  return {mandanti,occupati};
}

// Un solo controller di sessione, senza persistenza di documenti o anagrafiche.
function proteggiPagina({svuota, carica, errore}) {
  const userEmail = document.getElementById('userEmail');
  const logoutButton = document.getElementById('logoutButton');
  let utenteId = null, generazione = 0, accesso = false, uscita = false;

  function termina() {
    ++generazione;
    accesso = false;
    utenteId = null;
    svuota();
    userEmail.textContent = 'Area cliente';
    window.location.replace('area-riservata.html');
  }

  async function caricaVista() {
    svuota();
    const richiesta = ++generazione;
    const valida = () => richiesta === generazione && accesso && !uscita;
    if (!valida()) return;
    try {
      await carica(valida);
    } catch (e) {
      if (valida()) {
        svuota();
        errore(e?.message === 'accesso_non_autorizzato'
          ? 'Consultazione non autorizzata per il tuo account.'
          : 'Impossibile caricare le aziende. Ricarica la pagina.');
      }
    }
  }

  async function verificaAccesso() {
    const richiesta = ++generazione;
    svuota();
    try {
      const {data,error} = await supabase.auth.getSession();
      if (richiesta !== generazione || uscita) return;
      if (error || !data?.session) {termina();return;}
      const user = data.session.user;
      const {data:profilo,error:erroreProfilo} = await supabase.from('profili_utenti')
        .select('ruolo').eq('id',user.id).single();
      if (richiesta !== generazione || uscita) return;
      if (erroreProfilo || profilo?.ruolo !== 'cliente') {
        termina();
        return;
      }
      utenteId = user.id;
      accesso = true;
      userEmail.textContent = user.email || 'Area cliente';
      void caricaVista();
    } catch {
      if (richiesta === generazione && !uscita) termina();
    }
  }

  supabase.auth.onAuthStateChange((evento,sessione) => {
    if (evento === 'SIGNED_OUT' ||
        (utenteId && sessione?.user?.id && sessione.user.id !== utenteId)) termina();
  });
  window.addEventListener('pagehide',() => {
    ++generazione;
    accesso = false;
    utenteId = null;
    userEmail.textContent = 'Area cliente';
    svuota();
  });
  window.addEventListener('pageshow',e => {
    if (e.persisted) void verificaAccesso();
  });
  logoutButton.addEventListener('click',async () => {
    if (uscita) return;
    uscita = true;
    ++generazione;
    svuota();
    logoutButton.disabled = true;
    logoutButton.textContent = 'Uscita in corso...';
    try {
      const {error} = await supabase.auth.signOut({scope:'local'});
      if (error) throw error;
      termina();
    } catch {
      uscita = false;
      logoutButton.disabled = false;
      logoutButton.textContent = "↪ Esci dall'area riservata";
      alert('Non è stato possibile completare la disconnessione.');
      if (accesso) void caricaVista();
      else void verificaAccesso();
    }
  });
  void verificaAccesso();
}

function riquadro({nome,href,settore,descrizione}) {
  const a = el('a','','company-card');
  a.href = href;
  const corpo = el('div');
  corpo.append(el('h3',nome));
  if (descrizione) corpo.append(el('p',descrizione));
  a.append(corpo,el('span',SETTORI[settore],'company-tag'));
  return a;
}

export function avviaElencoMandanti() {
  const griglia = document.getElementById('elencoMandantiClienti');
  const stato = document.getElementById('statoMandantiClienti');
  const colonne = Object.fromEntries(Object.keys(SETTORI).map(s =>
    [s,griglia.querySelector('[data-settore="' + s + '"]')]));
  if (Object.values(colonne).some(n => !n)) throw new Error('Colonne mancanti');

  proteggiPagina({
    svuota() {
      griglia.hidden = true;
      Object.values(colonne).forEach(n => n.replaceChildren());
      messaggio(stato,'');
    },
    errore(testo) {messaggio(stato,testo,true);},
    async carica(valida) {
      messaggio(stato,'Caricamento aziende…');
      const {mandanti,occupati} = await leggiMandanti(null);
      if (!valida()) return;
      const marchiPubblicati = new Set(mandanti.map(m => normalizza(m.nome)));
      for (const [settore,colonna] of Object.entries(colonne)) {
        const elementi = [];
        for (const m of mandanti) {
          if (m.settori.includes(settore)) {
            elementi.push({
  nome: m.nome,
  href: linkMandante(m.id),
  settore,
  descrizione: m.descrizione
});
          }
        }
        for (const [codice,m] of Object.entries(TEMPORANEE)) {
          if (m.settore === settore && !occupati.includes(codice) &&
              !marchiPubblicati.has(normalizza(m.nome))) {
            elementi.push({
              nome:m.nome, href:'mandante-cliente.html?azienda=' + encodeURIComponent(codice),
              settore, descrizione:m.descrizione
            });
          }
        }
        elementi.sort((a,b) => a.nome.localeCompare(b.nome,'it'));
        if (!elementi.length) colonna.append(el('div','Nessuna mandante disponibile.','future-card'));
        else colonna.append(...elementi.map(riquadro));
      }
      griglia.hidden = false;
      messaggio(stato,'');
    }
  });
}

export function avviaPaginaMandante() {
  const parametri = new URLSearchParams(window.location.search);
  const id = parametri.get('id');
  const codice = parametri.get('azienda');
  const registrata = idValido(id) && !codice && parametri.getAll('id').length === 1;
  const temporanea = !id && !!codice && Object.hasOwn(TEMPORANEE,codice) &&
    parametri.getAll('azienda').length === 1;
  if (!registrata && !temporanea) {
    window.location.replace('settori-mandanti.html');
    return;
  }
  const aziendaId = registrata ? id.toLowerCase() : null;
  const sezione = document.getElementById('documentazione-mandante');
  const root = document.getElementById('archivioDocumentiCliente');
  const stato = document.getElementById('statoMandanteCliente');
  const nome = document.getElementById('nomeMandante');
  const titolo = document.getElementById('titoloMandante');
  const settore = document.getElementById('settoreMandante');
  const etichetta = document.getElementById('etichettaSettore');
  const descrizione = document.getElementById('descrizioneMandante');
  let archivio = null;

  function intestazione(m) {
    document.title = m.nome + ' | Sambati Rappresentanze IA';
    nome.textContent = m.nome;
    titolo.textContent = m.nome;
    const testo = 'Azienda mandante · ' + m.settori.map(s=>SETTORI[s]).join(' · ');
    settore.textContent = testo;
    etichetta.textContent = testo;
    descrizione.textContent = m.descrizione || '';
  }

  proteggiPagina({
    svuota() {
      archivio?.destroy();
      archivio = null;
      root.replaceChildren();
      sezione.hidden = true;
      document.title = 'Azienda mandante | Sambati Rappresentanze IA';
      for (const n of [nome,titolo,settore,etichetta]) n.textContent = 'Azienda mandante';
      descrizione.textContent = '';
      messaggio(stato,'');
    },
    errore(testo) {messaggio(stato,testo,true);},
    async carica(valida) {
      messaggio(stato,'Caricamento azienda…');
      const {mandanti,occupati} = await leggiMandanti(aziendaId);
      if (!valida()) return;
      if (registrata) {
        if (mandanti.length !== 1) {
          messaggio(stato,'Azienda non disponibile per il tuo account.');
          return;
        }
        intestazione(mandanti[0]);
      } else {
        const m = TEMPORANEE[codice];
        const corrispondenti = mandanti.filter(a=>normalizza(a.nome)===normalizza(m.nome));
        if (occupati.includes(codice) || corrispondenti.length > 0) {
          if (corrispondenti.length === 1) window.location.replace(linkMandante(corrispondenti[0].id));
          else messaggio(stato,'Azienda non disponibile. Torna alle aziende mandanti.');
          return;
        }
        intestazione({...m,settori:[m.settore]});
      }
      const {montaArchivioDocumentiCliente} = await import('./archivio-documenti-cliente.js');
      if (!valida()) return;
      sezione.hidden = false;
      messaggio(stato,'');
      archivio = montaArchivioDocumentiCliente({
        root,supabase,valida:()=>valida() && !sezione.hidden,
        aziendaId,soloMandante:true
      });
    }
  });
}
