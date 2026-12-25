// Agenzia Sambati — Caricamento PDF protetto (COLLAUDO)

import { inviaDocumentoR2 } from './invio-documenti-r2.js';

const MAX_PDF_BYTES = 20_000_000;
const ORIGINE_COLLAUDO = 'https://agenzia-sambati-collaudo.onrender.com';

const MESSAGGI_CARICAMENTO = {

  caricamento_non_abilitato:
    'Il caricamento dei PDF non è ancora abilitato.',

  operazione_non_abilitata:
    'Il caricamento dei PDF non è ancora abilitato.',

  documento_identico_gia_archiviato:
    'Un documento identico è già presente nell’archivio.',

  versione_identica_gia_archiviata:
    'Questo file è già presente nello storico documentale.',

  caricamento_identico_in_corso:
    'Il caricamento di questo documento è già in corso. Non ripetere l’operazione.',

  caricamento_identico_incerto:
    'Un precedente caricamento dello stesso file deve essere verificato. Non ripetere l’operazione.',

  caricamento_identico_da_verificare:
    'È presente un precedente caricamento dello stesso file da verificare.',

  esito_operazione_non_confermato:
    'Caricamento con esito non confermato. Non ripetere l’operazione prima di aver verificato il suo stato.',

  sessione_non_valida:
    'Sessione non valida. Accedi nuovamente.',

  autenticazione_richiesta:
    'Accedi nuovamente alla dashboard.',

  amministratore_non_autorizzato:
    'Non disponi delle autorizzazioni necessarie.',

  caricamento_in_corso:
    'Attendi il completamento del caricamento in corso.',

  file_eccessivo:
    'Il file supera il limite di 20 MB.',

  servizio_non_disponibile:
    'Servizio temporaneamente non disponibile.',

  impronta_con_dimensione_incoerente:
    'Incoerenza documentale rilevata. È necessaria una verifica.'

};

function messaggioCaricamento(motivo) {

  return typeof motivo === 'string' &&
    Object.hasOwn(MESSAGGI_CARICAMENTO, motivo)
    ? MESSAGGI_CARICAMENTO[motivo]
    : 'Caricamento non consentito. Verifica la disponibilità del servizio.';

}
async function controllaPdf(file) {
  if (!file || file.size < 16) {
    return 'Seleziona un file PDF non vuoto.';
  }
  if (file.size > MAX_PDF_BYTES) {
    return 'Il file supera il limite di 20 MB.';
  }
  if (file.name.length > 255 ||
      !/\.pdf$/i.test(file.name) ||
      /[\\/\x00-\x1f\x7f]/.test(file.name)) {
    return 'Il nome del file PDF non è valido.';
  }

  const decoder = new TextDecoder();
  const inizio = decoder.decode(
    await file.slice(0, 10).arrayBuffer()
  );
  if (!/^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(inizio)) {
    return 'Il contenuto del file non è riconosciuto come PDF.';
  }

  const fine = decoder.decode(
    await file.slice(Math.max(0, file.size - 1024)).arrayBuffer()
  );
  if (!/%%EOF[\x00\t\n\f\r ]*$/.test(fine)) {
    return 'Il file PDF sembra incompleto o non valido.';
  }
  return '';
}

export function montaCaricamentoDocumentoR2({
  area, supabase, aziende, azienda, filtroAzienda, filtroCategoria,
  categorie, attiva, autorizzaUscita, registraEditor,
  chiudiEditor, tornaElenco, completato, ui
}) {
  const { el, bottone, campo, opzione, selectAziende } = ui;
  const form = el('form', '', 'archivio-doc-box');
  area.append(form);
  form.append(el('h3', 'Carica documento PDF'));

  const a = campo(form, 'Azienda mandante *', 'azienda', 'select');
  selectAziende(a, true, 'Seleziona azienda');
  a.value = azienda?.id || filtroAzienda || '';
  a.required = true;
  a.disabled = !!azienda;

  const c = campo(form, 'Categoria *', 'categoria', 'select');
  opzione(c, '', 'Seleziona categoria');
  for (const [k, v] of Object.entries(categorie)) {
    opzione(c, k, v);
  }
  c.value = filtroCategoria || '';
  c.required = true;

  const t = campo(form, 'Titolo del documento *', 'titolo');
  t.required = true;
  t.maxLength = 250;

  const f = campo(form, 'File PDF *', 'file', 'file');
  f.accept = '.pdf,application/pdf';
  f.required = true;
  form.append(el('p', 'Dimensione massima: 20 MB.'));

  const dal = campo(form, 'Validità dal', 'dal', 'date');
  const al = campo(form, 'Validità al', 'al', 'date');
  const n = campo(form, 'Note', 'note', 'textarea');
  n.rows = 4;
  n.maxLength = 5000;

  form.append(
    el('p', 'Visibilità iniziale: Solo agenzia.'),
    el('p', 'Stato: Da verificare.'),
    el('p', 'Indicizzazione IA: Disabilitata.')
  );

  const bar = el('div', '', 'mandante-create-actions');
  const salva = el('button', 'Carica documento', 'mandante-create-button');
  salva.type = 'submit';

  const annulla = bottone('Annulla', () => {
    if (!autorizzaUscita()) return;
    chiudiEditor(form);
    tornaElenco();
  });

  bar.append(salva, annulla);
  form.append(bar);

  const msg = el('p', '', 'mandante-create-error r2-lettura-error');
  msg.setAttribute('role', 'alert');
  form.append(msg);

    const campi = [a, c, t, f, dal, al, n];
  let inCorso = false;
  let bloccato = false;
  const valido = () => attiva() && form.isConnected;

  registraEditor(form, campi, () => inCorso);

  form.addEventListener('input', () => {
    if (!inCorso && !bloccato) msg.textContent = '';
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();

    if (!valido() || inCorso || bloccato) return;

    msg.textContent = '';

    if (location.origin !== ORIGINE_COLLAUDO) {
      msg.textContent = 'Operazione non disponibile in questo ambiente.';
      return;
    }

    if (!aziende.some(x => x.id === a.value && x.stato === 'attiva') ||
        (azienda && a.value !== azienda.id) ||
        !Object.hasOwn(categorie, c.value) ||
        !t.value.trim() ||
        t.value.length > 250 ||
        n.value.length > 5000 ||
        (dal.value && al.value && dal.value > al.value)) {
      msg.textContent = 'Controlla i campi obbligatori e le date di validità.';
      return;
    }

    const file = f.files?.[0];

    const metadati = {
      azienda_id: a.value,
      categoria: c.value,
      titolo: t.value.trim(),
      note: n.value.trim() || null,
      data_validita_dal: dal.value || null,
      data_validita_al: al.value || null
    };

    let invioAvviato = false;
    let eseguito = false;

    inCorso = true;
    campi.forEach(x => x.disabled = true);
    salva.disabled = true;
    annulla.disabled = true;
    salva.textContent = 'Controllo file…';

    try {

      const errore = await controllaPdf(file);

      if (!valido()) return;

      if (errore) {
        msg.textContent = errore;
        return;
      }

      salva.textContent = 'Caricamento in corso…';

      invioAvviato = true;

      const esito = await inviaDocumentoR2({
        supabase,
        file,
        metadati,
        attiva: valido
      });

      if (!valido()) return;

      if (esito.stato === 'eseguita') {

        eseguito = true;
        bloccato = true;

        chiudiEditor(form);
        completato(metadati);

        return;

      }

      bloccato = esito.stato === 'incerta' ||
        [
          'caricamento_identico_incerto',
          'caricamento_identico_in_corso',
          'caricamento_identico_da_verificare'
        ].includes(esito.motivo);

      msg.textContent = messaggioCaricamento(esito.motivo);

    } catch {

      if (!valido()) return;

      if (eseguito) {
        bloccato = true;
        msg.textContent = 'Documento caricato. Torna all’archivio per aggiornare l’elenco.';
      } else if (invioAvviato) {
        bloccato = true;
        msg.textContent = messaggioCaricamento('esito_operazione_non_confermato');
      } else {
        msg.textContent = 'Impossibile controllare il file selezionato.';
      }

    } finally {

      inCorso = false;

      if (valido()) {
        campi.forEach(x => x.disabled = bloccato);
        a.disabled = bloccato || !!azienda;
        salva.disabled = bloccato;
        annulla.disabled = false;
        salva.textContent = 'Carica documento';
      }

    }

  });
}
