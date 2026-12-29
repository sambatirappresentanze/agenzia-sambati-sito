// Agenzia Sambati — Gestione Conoscenza documentale IA (COLLAUDO)
import {
  preparaIndicizzazioneDocumentoR2,
  registraIndicizzazioneDocumentoR2
} from './indicizzazione-documenti-r2.js';

const ORIGINE = 'https://agenzia-sambati-collaudo.onrender.com';

const STATI = {
  non_indicizzato: 'Non indicizzato',
  indicizzato: 'Indicizzato',
  indice_non_conforme: 'Indice non conforme',
  da_indicizzare: 'In attesa',
  in_corso: 'In corso',
  errore: 'Errore'
};

const MESSAGGI = {
  accesso_non_autorizzato: 'Accesso non autorizzato.',
  documento_non_disponibile: 'Documento non disponibile.',
  documento_gia_modificato: 'Documento aggiornato. Torna all’elenco e riaprilo.',
  documento_non_verificato: 'Il documento non è verificato.',
  documento_non_idoneo: 'Il documento non è idoneo.',
  indicizzazione_non_autorizzata: 'Indicizzazione non autorizzata.',
  visibilita_non_conforme: 'Visibilità non conforme.',
  operazione_non_abilitata: 'Operazione non ancora abilitata.',
  risorse_non_autorizzate: 'Risorse non autorizzate.',
  lettura_interrotta: 'Estrazione interrotta.',
  esito_registrazione_non_verificabile:
    'Esito non verificabile. Aggiorna lo stato prima di un nuovo tentativo.'
};

function el(tag, testo = '', classe = '') {
  const nodo = document.createElement(tag);
  nodo.textContent = testo;
  if (classe) nodo.className = classe;
  return nodo;
}

function bottone(testo, azione) {
  const b = el('button', testo, 'mandante-create-button');
  b.type = 'button';
  b.addEventListener('click', azione);
  return b;
}

function riga(root, nome, valore) {
  const p = el('p');
  p.append(el('strong', nome + ': '), el('span', String(valore ?? 'Non disponibile')));
  root.append(p);
}

function messaggio(motivo) {
  if (typeof motivo !== 'string') return 'Operazione non riuscita.';
  if (Object.hasOwn(MESSAGGI, motivo)) return MESSAGGI[motivo];
  return /^[a-z0-9_]{1,128}$/.test(motivo)
    ? 'Operazione non riuscita (' + motivo + ').'
    : 'Operazione non riuscita.';
}

export function montaGestioneIndicizzazioneR2({
  root, supabase, documento, nomeAzienda,
  valida, registraEditor, chiudiEditor, tornaElenco
}) {
  const box = el('div', '', 'archivio-doc-box');
  root.replaceChildren(box);
  const attiva = () => box.parentElement === root && box.isConnected && valida();
  const corrente = { ...documento };

  if (location.origin !== ORIGINE || corrente.origine !== 'r2') {
    box.append(el('p', 'Documento non disponibile per questa operazione.'));
    box.append(bottone('Torna all’elenco', tornaElenco));
    return;
  }

  let stato = null;
  let preparazione = null;
  let occupata = false;
  let controller = null;
  let posizione = 0;

  const titolo = el('h3', 'Indicizzazione IA');
  const dettagli = el('div');
  riga(dettagli, 'Azienda', nomeAzienda);
  riga(dettagli, 'Documento', corrente.titolo);
  riga(dettagli, 'Versione', corrente.numero_versione);

  const statoBox = el('div');
    const feedback = el('div');
  const feedbackTesto = el('p');
  feedbackTesto.setAttribute('role', 'status');
  feedbackTesto.hidden = true;
  feedback.append(feedbackTesto);
  const azioni = el('div', '', 'mandante-create-actions');
  const anteprima = el('div');

  const segnale = el('input');
  segnale.type = 'hidden';
  segnale.value = '';

   const conferma = el('input');
  conferma.type = 'checkbox';

  Object.assign(conferma.style, {
    width: '21px',
    height: '21px',
    minWidth: '21px',
    minHeight: '0',
    flex: '0 0 21px',
    boxSizing: 'border-box',
    margin: '0',
    padding: '0',
    accentColor: '#286A96',
    cursor: 'pointer'
  });

  const etichetta = el('label');

  Object.assign(etichetta.style, {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    margin: '12px 0',
    fontWeight: '600',
    lineHeight: '1.45',
    cursor: 'pointer'
  });

  etichetta.append(
    conferma,
    el('span', 'Ho verificato gli estratti e confermo la registrazione.')
  );

  const testo = el('textarea');
  testo.readOnly = true;
  testo.rows = 12;
  testo.style.width = '100%';
  testo.setAttribute('aria-label', 'Testo estratto dal PDF');
  const posizioneBox = el('p');
  const riepilogo = el('div');

    function mostra(t, errore = false, riuscita = false) {
    if (!attiva()) return;

    window.SambatiConferme?.rimuovi?.(feedback);
    feedbackTesto.textContent = '';
    feedbackTesto.hidden = true;

    if (
      riuscita && !errore && t &&
      window.SambatiConferme?.mostra?.(
        feedback, t, {scorrimento:false}
      )
    ) return;

    feedbackTesto.className = errore ? 'mandante-create-error' : '';
    feedbackTesto.textContent = t;
    feedbackTesto.hidden = !t;
  }

  function mostraEstratto() {
    if (!preparazione) return;
    const e = preparazione.estratti[posizione];
    posizioneBox.textContent = 'Estratto ' + (posizione + 1) + ' di ' +
      preparazione.numero_estratti + ' — Pagina ' + e.pagina;
    testo.value = e.contenuto;
    aggiornaControlli();
  }

  function rimuoviAnteprima() {
    preparazione = null;
    segnale.value = '';
    conferma.checked = false;
    testo.value = '';
    posizioneBox.textContent = '';
    riepilogo.replaceChildren();
    anteprima.hidden = true;
  }

  function mostraAnteprima() {
    const p = preparazione;
    segnale.value = 'estratti_da_registrare';
    posizione = 0;
    conferma.checked = false;
    riepilogo.replaceChildren();
    riga(riepilogo, 'Pagine complessive', p.numero_pagine);
    riga(riepilogo, 'Pagine con testo', p.pagine_con_testo);
    riga(riepilogo, 'Pagine senza testo estratto', p.pagine_senza_testo);
    riga(riepilogo, 'Estratti', p.numero_estratti);
    riga(riepilogo, 'Byte di testo', p.testo_bytes);
    anteprima.hidden = false;
    mostraEstratto();
  }

  function aggiornaControlli() {
    const flag = stato?.indicizzabile_ia;
    const idoneo = stato?.verifica?.idoneo === true &&
      ['solo_agenzia', 'clienti_autorizzati'].includes(corrente.visibilita);

    autorizza.textContent = flag === true
      ? 'Revoca indicizzazione IA' : 'Autorizza indicizzazione IA';
    autorizza.disabled = occupata || !!preparazione ||
      stato?.gestione_abilitata !== true || (flag !== true && !idoneo);

    estrai.disabled = occupata || !!preparazione || stato?.puo_avviare !== true;
    aggiorna.disabled = occupata;
    indietro.disabled = occupata;
    interrompi.hidden = !controller;
    interrompi.disabled = !controller || controller.signal.aborted;
    precedente.disabled = occupata || !preparazione || posizione === 0;
    successivo.disabled = occupata || !preparazione ||
      posizione >= preparazione.numero_estratti - 1;
    conferma.disabled = occupata || !preparazione;
    registra.disabled = occupata || !preparazione || !conferma.checked ||
      stato?.puo_avviare !== true;
    scarta.disabled = occupata || !preparazione;
  }

  async function esegui(azione) {
    if (!attiva() || occupata) return;
    occupata = true;
    aggiornaControlli();
    try {
      await azione();
    } catch {
      stato = null;
      statoBox.replaceChildren(el('p', 'Stato da verificare.'));
      mostra('Esito non verificabile. Aggiorna lo stato.', true);
    } finally {
      occupata = false;
      controller = null;
      if (attiva()) aggiornaControlli();
    }
  }

  async function caricaStato() {
    stato = null;
    statoBox.replaceChildren(el('p', 'Verifica dello stato…'));
    const { data, error } = await supabase.rpc(
      'cc_stato_indicizzazione_documento_r2', {
        p_azienda_id: corrente.azienda_id,
        p_documento_id: corrente.id,
        p_revisione_attesa: corrente.revisione
      }
    );
    if (!attiva()) return false;
    statoBox.replaceChildren();

    if (error || data?.success !== true ||
        data.documento_id !== corrente.id ||
        data.azienda_id !== corrente.azienda_id ||
        data.numero_versione !== corrente.numero_versione ||
        data.revisione !== corrente.revisione ||
        typeof data.indicizzabile_ia !== 'boolean') {
      statoBox.append(el('p', 'Stato non disponibile.'));
      mostra(messaggio(data?.motivo), true);
      return false;
    }

    stato = data;
    corrente.indicizzabile_ia = data.indicizzabile_ia;
    riga(statoBox, 'Idoneità', data.verifica?.idoneo === true ? 'Idoneo' : 'Non idoneo');
    if (data.verifica?.idoneo !== true) {
      riga(statoBox, 'Motivo', messaggio(data.verifica?.motivo));
    }
    riga(statoBox, 'Autorizzazione IA', data.indicizzabile_ia ? 'Autorizzata' : 'Non autorizzata');
    riga(statoBox, 'Indice', Object.hasOwn(STATI, data.stato_indice)
      ? STATI[data.stato_indice] : 'Non disponibile');
    if (data.gia_indicizzato === true) {
      riga(statoBox, 'Pagine indicizzate', data.numero_pagine);
      riga(statoBox, 'Versione estrattore', data.versione_estrattore);
    }
    riga(statoBox, 'Gestione autorizzazioni', data.gestione_abilitata ? 'Abilitata' : 'Disabilitata');
    riga(statoBox, 'Lettura PDF', data.lettura_abilitata ? 'Abilitata' : 'Disabilitata');
    riga(statoBox, 'Registrazione estratti', data.registrazione_abilitata ? 'Abilitata' : 'Disabilitata');
    riga(statoBox, 'Consultazione IA', data.consultazione_abilitata ? 'Abilitata' : 'Disabilitata');

    if (preparazione && data.gia_indicizzato === true) {
      rimuoviAnteprima();
      mostra('Indice già presente. Nessuna nuova registrazione necessaria.');
    }
    return true;
  }

  const autorizza = bottone('Autorizza indicizzazione IA', () => esegui(async () => {
    if (stato?.gestione_abilitata !== true || preparazione) return;
    const valore = stato.indicizzabile_ia !== true;
    if (valore && (stato.verifica?.idoneo !== true ||
        !['solo_agenzia', 'clienti_autorizzati'].includes(corrente.visibilita))) return;
    if (!confirm(valore
      ? 'Autorizzare l’indicizzazione di questa versione?'
      : 'Revocare l’autorizzazione IA? Gli eventuali estratti già registrati non saranno cancellati.'
    )) return;
    mostra('Aggiornamento autorizzazione…');
    const { data, error } = await supabase.rpc(
      'cc_imposta_indicizzabilita_documento_r2', {
        p_azienda_id: corrente.azienda_id,
        p_documento_id: corrente.id,
        p_revisione_attesa: corrente.revisione,
        p_indicizzabile: valore
      }
    );
    if (!attiva()) return;
    const d = data?.documento;
    if (!error && data?.success === false) {
      mostra(messaggio(data.motivo), true);
      return;
    }
    if (error || data?.success !== true || data.modificato !== true ||
        d?.id !== corrente.id || d?.azienda_id !== corrente.azienda_id ||
        d?.numero_versione !== corrente.numero_versione ||
        d?.revisione !== corrente.revisione + 1 ||
        d?.visibilita !== corrente.visibilita ||
        d?.indicizzabile_ia !== valore) {
      stato = null;
      statoBox.replaceChildren(el('p', 'Stato da verificare.'));
      mostra('Esito non verificabile. Torna all’elenco e riapri il documento.', true);
      return;
    }
    corrente.revisione = d.revisione;
    corrente.indicizzabile_ia = d.indicizzabile_ia;
    if (await caricaStato()) {
            mostra(
        valore ? 'Indicizzazione autorizzata.' : 'Autorizzazione revocata.',
        false,
        true
      );
    }
  }));

  const estrai = bottone('Estrai testo PDF', () => esegui(async () => {
    if (stato?.puo_avviare !== true || preparazione) return;
    controller = new AbortController();
    aggiornaControlli();
    const esito = await preparaIndicizzazioneDocumentoR2({
      supabase, documento: corrente, signal: controller.signal, attiva,
      onAvanzamento: a => mostra(a.fase === 'estrazione'
        ? 'Estrazione pagina ' + a.pagina + ' di ' + a.totale + '…'
        : 'Acquisizione protetta del PDF…')
    });
    if (!attiva()) return;
    if (controller.signal.aborted) {
      mostra('Estrazione interrotta.');
      return;
    }
    if (esito.success !== true) {
      mostra(messaggio(esito.motivo), true);
      return;
    }
    if (esito.riutilizzata === true) {
      if (await caricaStato()) mostra('Indice già presente. Nessuna nuova estrazione.');
      return;
    }
    preparazione = esito.preparazione;
    mostraAnteprima();
    mostra('Estrazione completata. Nessun estratto registrato.');
  }));

  const registra = bottone('Registra estratti', () => esegui(async () => {
    if (!preparazione || !conferma.checked || stato?.puo_avviare !== true) return;
    mostra('Registrazione protetta degli estratti…');
    const esito = await registraIndicizzazioneDocumentoR2({
      supabase, preparazione, confermata: true, attiva
    });
    if (!attiva()) return;
    if (esito.success !== true) {
      conferma.checked = false;
      if (esito.motivo === 'esito_registrazione_non_verificabile') {
        stato = null;
        statoBox.replaceChildren(el('p', 'Stato da verificare.'));
      }
      mostra(messaggio(esito.motivo), true);
      return;
    }
    rimuoviAnteprima();
    if (await caricaStato()) {
            mostra(
        esito.riutilizzata
          ? 'Indice già presente. Nessun duplicato registrato.'
          : 'Estratti registrati correttamente.',
        false,
        !esito.riutilizzata
      );
    }
  }));

  const aggiorna = bottone('Aggiorna stato', () => esegui(async () => {
    mostra('');
    await caricaStato();
  }));
  const interrompi = bottone('Interrompi estrazione', () => {
    if (controller) {
      controller.abort();
      aggiornaControlli();
    }
  });
  const precedente = bottone('Precedente', () => {
    if (!occupata && preparazione && posizione > 0) {
      posizione--;
      mostraEstratto();
    }
  });
  const successivo = bottone('Successivo', () => {
    if (!occupata && preparazione && posizione < preparazione.numero_estratti - 1) {
      posizione++;
      mostraEstratto();
    }
  });
  const scarta = bottone('Scarta anteprima', () => {
    if (occupata || !preparazione) return;
    if (!confirm('Scartare la preparazione in memoria? Eventuali registrazioni già eseguite non verranno annullate.')) return;
    rimuoviAnteprima();
    mostra('Anteprima scartata.');
    aggiornaControlli();
  });
  const indietro = bottone('Torna all’elenco', () => {
    if (occupata) return;
    if (preparazione && !confirm('Uscire senza conservare l’anteprima?')) return;
    rimuoviAnteprima();
    chiudiEditor(box);
    tornaElenco();
  });

  conferma.addEventListener('change', aggiornaControlli);

  const navigazione = el('div', '', 'mandante-create-actions');
  navigazione.append(precedente, successivo);
  const azioniAnteprima = el('div', '', 'mandante-create-actions');
  azioniAnteprima.append(registra, scarta);

  anteprima.append(
    el('h4', 'Revisione estratti'),
    riepilogo,
    el('p', 'Le pagine prive di testo possono contenere scansioni o immagini. Le tabelle non sono ricostruite automaticamente. Verifica la completezza e la correttezza degli estratti.'),
    posizioneBox, testo, navigazione, etichetta, azioniAnteprima
  );
  anteprima.hidden = true;
  azioni.append(indietro, aggiorna, autorizza, estrai, interrompi);
  box.append(titolo, dettagli, statoBox, azioni, feedback, anteprima, segnale);

  registraEditor(box, [segnale], () => occupata);
  aggiornaControlli();
  void esegui(caricaStato);
}
