// Agenzia Sambati — Caricamento PDF (COLLAUDO)
// Prima fase: solo interfaccia e controlli locali, senza invii.

const MAX_PDF_BYTES = 20_000_000;
const ORIGINE_COLLAUDO = 'https://agenzia-sambati-collaudo.onrender.com';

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
  area, aziende, azienda, filtroAzienda, filtroCategoria,
  categorie, attiva, autorizzaUscita, registraEditor,
  chiudiEditor, tornaElenco, ui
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
  const valido = () => attiva() && form.isConnected;

  registraEditor(form, campi, () => inCorso);
  form.addEventListener('input', () => {
    if (!inCorso) msg.textContent = '';
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!valido() || inCorso) return;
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
    inCorso = true;
    campi.forEach(x => x.disabled = true);
    salva.disabled = true;
    annulla.disabled = true;
    salva.textContent = 'Controllo file…';

    try {
      const errore = await controllaPdf(file);
      if (!valido()) return;
      msg.textContent = errore ||
        'Il caricamento dei PDF non è ancora abilitato.';
    } catch {
      if (valido()) msg.textContent = 'Impossibile controllare il file selezionato.';
    } finally {
      inCorso = false;
      if (valido()) {
        campi.forEach(x => x.disabled = false);
        a.disabled = !!azienda;
        salva.disabled = false;
        annulla.disabled = false;
        salva.textContent = 'Carica documento';
      }
    }
  });
}
