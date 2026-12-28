// Agenzia Sambati — Archivio documentale condiviso (COLLAUDO)
// Gestione URL, versioni, verifica manuale e visibilità. Nessun caricamento o richiesta automatica a servizi esterni.
import { apriDocumentoR2 } from './lettura-documenti-r2.js';
import { montaCaricamentoDocumentoR2 } from './caricamento-documenti-r2.js';
const CATEGORIE = {
  cataloghi: 'Cataloghi', listini: 'Listini', schede_tecniche: 'Schede tecniche',
  manuali_installazione: 'Manuali di installazione', certificazioni: 'Certificazioni',
  documentazione_commerciale: 'Documentazione commerciale'
};
const STATI_VERIFICA = {
  da_verificare: 'Da verificare',
  verificato: 'Verificato',
  non_disponibile: 'Non disponibile'
};
const VISIBILITA_DOCUMENTO = {
  solo_agenzia: 'Solo agenzia',
  clienti_autorizzati: 'Clienti autorizzati'
};
const PAGINA = 50;
const CAMPI = 'id,azienda_id,titolo,categoria,origine,url_ufficiale,nome_file,numero_versione,revisione,note,data_validita_dal,data_validita_al,visibilita,indicizzabile_ia,stato_verifica,verificato_il,caricato_il';
const ERRORI = {
  accesso_non_autorizzato: 'Accesso non autorizzato.',
  azienda_non_disponibile: 'Azienda non disponibile.',
  azienda_non_attiva: 'La mandante non è attiva. È consentito soltanto ripristinare la visibilità Solo agenzia.',
  documento_non_verificato: 'Prima di condividere il documento è necessario verificarne il collegamento.',
  documento_non_in_validita: 'Il documento non rientra nel periodo di validità.',
  richiesta_non_valida: 'Richiesta non valida. Controlla la visibilità selezionata.',
  documento_non_disponibile: 'Documento non disponibile per questa operazione.',
  documento_gia_modificato: 'Il documento è stato aggiornato. Torna all’elenco e riaprilo.',
  documento_gia_presente: 'Questo URL è già registrato per la stessa azienda.',
  necessaria_nuova_versione: 'Per cambiare URL, utilizza Nuova versione.',
  url_non_valido: 'Inserisci un URL HTTPS valido.',
  dati_non_validi: 'Controlla titolo, categoria, note e date di validità.',
  isolamento_non_supportato: 'Operazione non disponibile. Torna all’elenco e riprova.'
};
function el(tag, testo = '', classe = '') {
  const nodo = document.createElement(tag);
  if (testo !== '') nodo.textContent = testo;
  if (classe) nodo.className = classe;
  return nodo;
}
function bottone(testo, azione) {
  const b = el('button', testo, 'mandante-create-button');
  b.type = 'button';
  b.addEventListener('click', azione);
  return b;
}
function opzione(select, valore, testo) {
  const o = el('option', testo); o.value = valore; select.append(o);
}
function campo(form, etichetta, nome, tipo = 'text') {
  const label = el('label', etichetta);
  const c = el(['select','textarea'].includes(tipo) ? tipo : 'input');
  if (c.tagName === 'INPUT') c.type = tipo;
  c.name = nome;
  c.id = 'archivio-doc-' + nome;
  label.htmlFor = c.id;
  form.append(label, c);
  return c;
}
function riga(root, etichetta, valore) {
  const p = el('p'); p.append(el('strong', etichetta + ': '), el('span', String(valore ?? 'Non inserito'))); root.append(p);
}
function mostraStatoVerifica(root, documento) {
    riga(root, 'Stato della verifica', STATI_VERIFICA[documento.stato_verifica] || 'Stato non disponibile');
  const data = documento.verificato_il ? new Date(documento.verificato_il) : null;
  if (data && Number.isFinite(data.getTime())) {
    riga(root, documento.origine === 'url' ? 'Ultimo controllo manuale' : 'Verificato il',
      data.toLocaleString('it-IT', {timeZone: 'Europe/Rome'}));
  }
}
function mostraUrl(root, valore) {
  if (!valore) return;
  riga(root, 'URL registrato', valore);
  // Non si contatta il sito automaticamente. Un URL registrato non è un URL verificato.
  try {
    const u = new URL(valore);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return;
    root.append(bottone('Apri URL esterno', () => {
      if (confirm('Aprire il collegamento esterno? La fonte e il contenuto non sono garantiti dal sistema.')) {
        window.open(u.href, '_blank', 'noopener,noreferrer');
      }
    }));
  } catch { /* URL non utilizzabile */ }
}
export function montaArchivioDocumentale({root, supabase, azienda = null, valida, autorizzaUscita, registraEditor, chiudiEditor, aggiornaContatore, modalitaConoscenzaIa = false}) {
  const area = el('div', '', 'archivio-docs');
  root.replaceChildren(area);
  const attiva = () => area.isConnected && area.parentElement === root && valida();
  let aziende = [];
  let filtroAzienda = azienda?.id || '';
  let filtroCategoria = '';
  let pagina = 0;
  let sequenza = 0;
  const nomeAzienda = id => {
    const a = aziende.find(x => x.id === id);
    return a ? (a.marchio || a.ragione_sociale) : 'Azienda non disponibile';
  };
  
  function errore(root, testo) {
    const p = el('p', testo, 'mandante-create-error'); p.setAttribute('role','alert'); root.append(p);
  }
  function selectAziende(select, soloAttive, vuoto) {
    opzione(select, '', vuoto);
    for (const a of aziende) {
      if (soloAttive && a.stato !== 'attiva') continue;
      opzione(select, a.id, (a.marchio || a.ragione_sociale) + (a.stato === 'attiva' ? '' : ' (' + a.stato + ')'));
    }
  }
  async function inizializza() {
    area.replaceChildren(el('p','Caricamento archivio…'));
    try {
      if (azienda) aziende = [azienda];
      else {
        const {data,error} = await supabase.from('aziende_mandanti').select('id,ragione_sociale,marchio,stato').order('ragione_sociale').order('id');
        if (error) throw error;
        aziende = data || [];
      }
      if (attiva()) await elenco();
    } catch {
      if (!attiva()) return;
      area.replaceChildren(); errore(area,'Impossibile caricare le aziende.'); area.append(bottone('Riprova', inizializza));
    }
  }
    async function elenco(conferma = '', avviso = '', tornaInAlto = false) {
    if (!attiva()) return;
    const richiesta = ++sequenza;
    const validaRichiesta = () => attiva() && richiesta === sequenza;
    area.replaceChildren();
    const feedback = el('div'); area.append(feedback);
        const riquadroConferma = conferma
      ? window.SambatiConferme.mostra(feedback, conferma, {scorrimento:false})
      : null;
        const riquadroAvviso = avviso
      ? el('div')
      : null;

    if (riquadroAvviso) {

      riquadroAvviso.setAttribute('role','status');

      Object.assign(riquadroAvviso.style, {
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '12px 16px',
        marginBottom: '16px',
        backgroundColor: '#EAF3FA',
        border: '1px solid #256589',
        borderRadius: '8px',
        color: '#17435F',
        fontWeight: '600'
      });

      const simbolo = el('span','ⓘ');

      simbolo.setAttribute('aria-hidden','true');
      simbolo.style.fontSize = '20px';
      simbolo.style.flexShrink = '0';

      riquadroAvviso.append(
        simbolo,
        el('span',avviso)
      );

      feedback.append(riquadroAvviso);

    }
    const strumenti = el('div','','archivio-doc-box'); area.append(strumenti);
    const filtri = el('div','','archivio-doc-filtri'); strumenti.append(filtri);
    if (!azienda) {
      const s = campo(filtri,'Azienda mandante','filtroAzienda','select');
      selectAziende(s,false,'Tutte le aziende'); s.value = filtroAzienda;
      s.addEventListener('change', () => { filtroAzienda = s.value; pagina = 0; void elenco(); });
    } else riga(filtri,'Azienda mandante',nomeAzienda(azienda.id));
    const c = campo(filtri,'Categoria','filtroCategoria','select');
    opzione(c,'','Tutte le categorie');
    for (const [k,v] of Object.entries(CATEGORIE)) opzione(c,k,v);
    c.value = filtroCategoria;
    c.addEventListener('change', () => { filtroCategoria = c.value; pagina = 0; void elenco(); });
    const azioni = el('div','','mandante-create-actions'); strumenti.append(azioni);
        if (!modalitaConoscenzaIa) {
      const aggiungi = bottone('+ Collega documento', () => editor('crea'));
      aggiungi.disabled = !aziende.some(a => a.stato === 'attiva' && (!azienda || a.id === azienda.id));
      const carica = bottone('+ Carica documento', () => editorCaricamentoR2());
      carica.disabled = aggiungi.disabled;
      azioni.append(aggiungi,carica);
      strumenti.append(el('p','Caricamento PDF in fase di collaudo. I nuovi documenti sono inizialmente riservati all’agenzia, senza indicizzazione IA.'));
    }
    azioni.append(bottone('Aggiorna', () => elenco()));
    const risultati = el('div'); area.append(risultati); risultati.append(el('p','Caricamento documenti…'));
    try {
      let q = supabase.from('mandanti_documenti').select(CAMPI).eq('versione_corrente',true).order('titolo').order('id');
            if (modalitaConoscenzaIa) q = q.eq('origine','r2').eq('formato','pdf');
      if (filtroAzienda) q = q.eq('azienda_id',filtroAzienda);
      if (filtroCategoria) q = q.eq('categoria',filtroCategoria);
      const {data,error} = await q.range(pagina * PAGINA, pagina * PAGINA + PAGINA);
      if (!validaRichiesta()) return;
      if (error) throw error;
      risultati.replaceChildren();
      const docs = data || [];
      if (!docs.length) risultati.append(el('p','Nessun documento presente.'));
      for (const d of docs.slice(0,PAGINA)) {
        const box = el('div','','archivio-doc-box'); risultati.append(box);
        box.append(el('h3',d.titolo));
        riga(box,'Azienda',nomeAzienda(d.azienda_id)); riga(box,'Categoria',CATEGORIE[d.categoria] || d.categoria);
        riga(box,'Conservazione',({url:'Collegamento URL',r2:'Cloudflare R2',supabase:'Supabase Storage'})[d.origine] || d.origine);
        riga(box,'Versione',d.numero_versione); riga(box,'Visibilità',VISIBILITA_DOCUMENTO[d.visibilita] || 'Non disponibile');
        mostraStatoVerifica(box,d);
        riga(box,'Validità dal',d.data_validita_dal); riga(box,'Validità al',d.data_validita_al);
        if (d.note) riga(box,'Note',d.note);
        if (d.origine === 'url') mostraUrl(box,d.url_ufficiale);
        else if (d.nome_file) riga(box,'File',d.nome_file);
        const bar = el('div','','mandante-create-actions'); box.append(bar);
                if (modalitaConoscenzaIa) {
          riga(box,'Autorizzazione IA',d.indicizzabile_ia === true ? 'Autorizzata' : 'Non autorizzata');
          bar.append(bottone('Gestisci indicizzazione IA', async () => {
            if (!validaRichiesta() || !autorizzaUscita()) return;
            const richiestaEditor = ++sequenza;
            const validaEditor = () => attiva() && richiestaEditor === sequenza;
            area.replaceChildren(el('p','Caricamento gestione indicizzazione…'));
            try {
              const { montaGestioneIndicizzazioneR2 } =
                await import('./gestione-conoscenza-documentale-ia.js');
              if (!validaEditor()) return;
              montaGestioneIndicizzazioneR2({
                root: area,
                supabase,
                documento: d,
                nomeAzienda: nomeAzienda(d.azienda_id),
                valida: validaEditor,
                registraEditor,
                chiudiEditor,
                tornaElenco: () => {
                  if (validaEditor()) void elenco('','',true);
                }
              });
            } catch {
              if (!validaEditor()) return;
              area.replaceChildren();
              errore(area,'Impossibile aprire la gestione dell’indicizzazione.');
              area.append(bottone('Torna all’elenco',() => elenco()));
            }
          }));
          continue;
        }
        if (d.origine === 'url' && d.visibilita === 'solo_agenzia' && !d.indicizzabile_ia && aziende.some(a => a.id === d.azienda_id && a.stato === 'attiva')) {
          bar.append(
            bottone('Modifica',() => editor('modifica',d)),
            bottone('Nuova versione',() => editor('nuova_versione',d)),
            bottone('Verifica collegamento',() => editorVerifica(d))
          );
        }
        if (d.origine === 'url' && Object.hasOwn(VISIBILITA_DOCUMENTO,d.visibilita)) {
          bar.append(bottone('Gestisci visibilità',() => editorVisibilita(d)));
          if (d.visibilita !== 'solo_agenzia') {
            box.append(el('p','Per modificare o verificare nuovamente questo collegamento, ripristina prima la visibilità Solo agenzia.'));
          }
        }
                if (
          d.origine === 'r2' &&
          aziende.some(
            a => a.id === d.azienda_id &&
                 a.stato === 'attiva'
          )
        ) {

          const feedbackLettura = el('p');

          feedbackLettura.hidden = true;

          feedbackLettura.setAttribute('role','status');

          const apri = bottone('Apri documento', () => {

            void apriDocumentoR2({
              supabase,
              documento: d,
              pulsante: apri,
              feedback: feedbackLettura,
              attiva: () =>
                validaRichiesta() && apri.isConnected
            });

          });

          bar.append(apri);
           if (
             d.visibilita === 'solo_agenzia' &&
             d.indicizzabile_ia === false
           ) {
                         bar.append(
  bottone('Modifica', () => editorMetadatiR2(d)),
  bottone('Nuova versione', () => editorCaricamentoR2(d)),
  bottone('Verifica documento', () => editorVerifica(d))
);
           }
          box.append(feedbackLettura);

        }
                if (
          d.origine === 'r2' &&
          Object.hasOwn(VISIBILITA_DOCUMENTO,d.visibilita)
        ) {

          bar.append(
            bottone('Gestisci visibilità', () => editorVisibilitaR2(d))
          );

          if (d.visibilita !== 'solo_agenzia') {

            box.append(el('p',
              'Per modificare o verificare nuovamente questo PDF, ripristina prima la visibilità Solo agenzia.'
            ));

          }

        }
        bar.append(bottone('Storico versioni',() => storico(d,0)));
      }
      const nav = el('div','','mandante-create-actions'); risultati.append(nav);
      if (pagina > 0) nav.append(bottone('Precedente',() => {pagina--; void elenco();}));
      if (docs.length > PAGINA) nav.append(bottone('Successiva',() => {pagina++; void elenco();}));
        } catch { if (validaRichiesta()) {risultati.replaceChildren(); errore(risultati,'Impossibile caricare i documenti. Utilizza Aggiorna.');} }
           finally {

      // Individuazione del titolo dell'archivio documentale

      const precedente = root.previousElementSibling;

      const candidato = precedente?.matches('h2,h3')
        ? precedente
        : precedente?.previousElementSibling;

      const inizioArchivio =
        candidato?.matches('h2,h3') &&
        candidato.textContent.trim() === 'Archivio documentale'
          ? candidato
          : strumenti;

            const destinazione =
        riquadroConferma ||
        riquadroAvviso ||
        (tornaInAlto ? inizioArchivio : null);

      if (destinazione && validaRichiesta()) {

        window.requestAnimationFrame(() => {

          if (!validaRichiesta() || !destinazione.isConnected) return;

          const posizionaInAlto =
            destinazione === inizioArchivio ||
            destinazione === riquadroAvviso;

          if (posizionaInAlto) {

            destinazione.style.scrollMarginTop = '20px';

          }

          destinazione.scrollIntoView({

            behavior: destinazione === riquadroAvviso
              ? 'instant'
              : window.matchMedia(
                  '(prefers-reduced-motion: reduce)'
                ).matches ? 'auto' : 'smooth',

            block: posizionaInAlto ? 'start' : 'center'

          });

        });

      }
    }
  }
    async function storico(d,indice) {

    if (!attiva()) return;

    const richiesta = ++sequenza;
    const validaRichiesta = () =>
      attiva() && richiesta === sequenza;

    area.replaceChildren(
      el('h3','Storico versioni — ' + d.titolo),
      bottone('Torna all’elenco',() => elenco())
    );

    const risultati = el('div');
risultati.style.marginTop = '16px';
      
    area.append(risultati);
    risultati.append(el('p','Caricamento versioni…'));

    try {

      const {data,error} = await supabase
        .from('mandanti_documenti_storico')
        .select('id,documento_id,numero_versione,titolo,categoria,origine,url_ufficiale,nome_file,note,data_validita_dal,data_validita_al,stato_verifica,verificato_il,caricato_il,registrato_il')
        .eq('documento_id',d.id)
        .order('numero_versione',{ascending:false})
        .range(indice*PAGINA,indice*PAGINA+PAGINA);

      if (!validaRichiesta()) return;
      if (error) throw error;

      risultati.replaceChildren();

      const versioni = data || [];
      const visibili = versioni.slice(0,PAGINA);

      if (visibili.some(v => v.origine === 'url')) {

        risultati.append(
          el('p','Per i collegamenti URL è conservato il riferimento, non una copia immutabile del contenuto.')
        );

      }

      if (!versioni.length) {

        risultati.append(
          el('p','Nessuna versione precedente.')
        );

      }

      for (const v of visibili) {

        const box = el('div','','archivio-doc-box');

        risultati.append(box);

        box.append(
          el('h4','Versione ' + v.numero_versione + ' — ' + v.titolo)
        );

        riga(box,'Categoria',CATEGORIE[v.categoria] || v.categoria);
        riga(box,'Origine',v.origine);
        riga(box,'Validità dal',v.data_validita_dal);
        riga(box,'Validità al',v.data_validita_al);
        riga(box,'Note',v.note);

        mostraStatoVerifica(box,v);

        riga(
          box,
          'Registrata nello storico',
          new Date(v.registrato_il).toLocaleString(
            'it-IT',
            {timeZone:'Europe/Rome'}
          )
        );

        if (v.origine === 'url') {

          mostraUrl(box,v.url_ufficiale);

        } else if (v.nome_file) {

          riga(box,'File',v.nome_file);

        }

        // CONSULTAZIONE PROTETTA DEL PDF STORICO

        if (
          v.origine === 'r2' &&
          v.documento_id === d.id &&
          Number.isSafeInteger(v.numero_versione) &&
          Number.isSafeInteger(d.numero_versione) &&
          v.numero_versione > 0 &&
          v.numero_versione < d.numero_versione &&
          aziende.some(
            a => a.id === d.azienda_id &&
                 a.stato === 'attiva'
          )
        ) {

          const feedbackLettura = el('p');

          feedbackLettura.hidden = true;

          feedbackLettura.setAttribute('role','status');

          const apri = bottone('Visualizza PDF',() => {

            void apriDocumentoR2({
              supabase,
              documento: d,
              versioneStorica: v,
              pulsante: apri,
              feedback: feedbackLettura,
              attiva: () =>
                validaRichiesta() && apri.isConnected
            });

          });

          const bar = el('div','','mandante-create-actions');

          bar.append(apri);

          box.append(bar,feedbackLettura);

        }

      }

      if (indice > 0) {

        risultati.append(
          bottone('Precedente',() => storico(d,indice-1))
        );

      }

      if (versioni.length > PAGINA) {

        risultati.append(
          bottone('Successiva',() => storico(d,indice+1))
        );

      }

    } catch {

      if (validaRichiesta()) {

        risultati.replaceChildren();

        errore(risultati,'Impossibile caricare lo storico.');

      }

    }

  }
  
    // VERIFICA MANUALE DEI COLLEGAMENTI E DEI PDF

  function editorVerifica(d) {

    if (!attiva() || !autorizzaUscita()) return;

    const pdf = d?.origine === 'r2';

    if (
      !d ||
      (!pdf && d.origine !== 'url') ||
      d.visibilita !== 'solo_agenzia' ||
      d.indicizzabile_ia !== false ||
      !aziende.some(a => a.id === d.azienda_id && a.stato === 'attiva') ||
      !Number.isSafeInteger(d.revisione) ||
      d.revisione < 1 ||
      (
        pdf &&
        (
          !Number.isSafeInteger(d.numero_versione) ||
          d.numero_versione < 1
        )
      )
    ) return;

    const richiesta = ++sequenza;

    area.replaceChildren();

    const form = el('form','','archivio-doc-box');
    area.append(form);

    form.append(el(
      'h3',
      pdf ? 'Verifica documento PDF' : 'Verifica collegamento'
    ));

    riga(form,'Documento',d.titolo);
    riga(form,'Azienda mandante',nomeAzienda(d.azienda_id));
    riga(form,'Versione',d.numero_versione);
    mostraStatoVerifica(form,d);

    let apri = null;
    let inCorso = false;
    let letturaInCorso = false;
    let incerto = false;

    const valido = () =>
      attiva() &&
      richiesta === sequenza &&
      form.isConnected;

    if (pdf) {

      riga(form,'File',d.nome_file);

      form.append(el('p',
        'Per registrare lo stato Verificato, apri il PDF corrente ' +
        'e controllane manualmente il contenuto. ' +
        'La lettura protetta deve essere stata completata negli ultimi 15 minuti.'
      ));

      const feedbackLettura = el('p');

      feedbackLettura.hidden = true;
      feedbackLettura.setAttribute('role','status');

      apri = bottone('Apri documento',async () => {

        if (
          !valido() ||
          inCorso ||
          letturaInCorso ||
          incerto
        ) return;

        letturaInCorso = true;

        msg.textContent = '';
        stato.disabled = true;
        salva.disabled = true;
        annulla.disabled = true;

        try {

          await apriDocumentoR2({
            supabase,
            documento: d,
            pulsante: apri,
            feedback: feedbackLettura,
            attiva: valido
          });

        } catch {

          if (valido()) {
            msg.textContent = 'Impossibile aprire il PDF.';
          }

        } finally {

          letturaInCorso = false;

          if (valido()) {
            stato.disabled = false;
            salva.disabled = incerto;
            annulla.disabled = false;
          }

        }

      });

      form.append(apri,feedbackLettura);

    } else {

      mostraUrl(form,d.url_ufficiale);

      form.append(el('p',
        'Apri il collegamento e controlla manualmente la fonte e il documento. ' +
        'La verifica non garantisce che il contenuto remoto rimanga invariato.'
      ));

    }

    const stato = campo(
      form,
      'Esito del controllo *',
      'statoVerifica',
      'select'
    );

    opzione(stato,'','Seleziona esito');
    opzione(stato,'verificato','Verificato');
    opzione(stato,'non_disponibile','Non disponibile');
    opzione(stato,'da_verificare','Da verificare (ripristina lo stato)');

    stato.required = true;

    const bar = el('div','','mandante-create-actions');
    form.append(bar);

    const salva = el('button','Salva verifica','mandante-create-button');
    salva.type = 'submit';

    const annulla = bottone('Annulla',() => {

      if (autorizzaUscita()) {

        chiudiEditor(form);
        void elenco('','',pdf);

      }

    });

    bar.append(salva,annulla);

    const msg = el(
      'p',
      '',
      pdf
        ? 'mandante-create-error r2-lettura-error'
        : 'mandante-create-error'
    );

    msg.setAttribute('role','alert');
    form.append(msg);

    registraEditor(
      form,
      [stato],
      () => inCorso || letturaInCorso
    );

    if (pdf) {

      window.requestAnimationFrame(() => {

        if (!valido()) return;

        form.style.scrollMarginTop = '20px';

        form.scrollIntoView({
          behavior: window.matchMedia(
            '(prefers-reduced-motion: reduce)'
          ).matches ? 'auto' : 'smooth',
          block: 'start'
        });

      });

    }

    form.addEventListener('submit',async e => {

      e.preventDefault();

      if (
        !valido() ||
        inCorso ||
        letturaInCorso ||
        incerto
      ) return;

      msg.textContent = '';

      const esito = stato.value;

      if (!Object.hasOwn(STATI_VERIFICA,esito)) {

        msg.textContent = 'Seleziona un esito valido.';
        return;

      }

      if (
        esito !== 'da_verificare' &&
        !confirm(
          'Confermi di aver effettuato il controllo manuale e di registrare l’esito "' +
          STATI_VERIFICA[esito] + '"?'
        )
      ) return;

      inCorso = true;

      stato.disabled = true;
      annulla.disabled = true;
      salva.disabled = true;

      if (apri) apri.disabled = true;

      salva.textContent = 'Salvataggio…';

      try {

        const {data,error} = await supabase.rpc(

          pdf
            ? 'cc_verifica_documento_r2'
            : 'registra_verifica_documento_url_mandante',

          {
            p_azienda_id: d.azienda_id,
            p_documento_id: d.id,
            p_revisione_attesa: d.revisione,
            p_stato_verifica: esito
          }

        );

        if (!valido()) return;

        if (error || !data) {

          throw new Error('Esito non verificabile');

        }

        if (data.success === false) {

          const erroriR2 = {

            operazione_non_abilitata:
              'La verifica dei PDF non è ancora abilitata.',

            lettura_protetta_recente_richiesta:
              'Prima di confermare la verifica, apri e controlla il PDF corrente. La lettura protetta deve risalire a meno di 15 minuti fa.',

            risorse_non_autorizzate:
              'Verifica non consentita dai controlli sulle risorse.',

            versione_documentale_in_sospeso:
              'È presente una nuova versione in corso o da verificare.',

            documento_non_conforme:
              'Documento non conforme ai controlli di integrità.',

            metadati_non_validi:
              'I metadati del documento non sono conformi.'

          };

          msg.textContent = data.motivo === 'dati_non_validi'
            ? 'Controlla l’esito selezionato.'
            : (
                (pdf && Object.hasOwn(erroriR2,data.motivo)
                  ? erroriR2[data.motivo]
                  : null)
                ||
                (Object.hasOwn(ERRORI,data.motivo)
                  ? ERRORI[data.motivo]
                  : null)
                ||
                'Registrazione della verifica non consentita.'
              );

          if (
            data.motivo === 'documento_gia_modificato' ||
            (pdf && data.motivo === 'documento_non_disponibile')
          ) {

            incerto = true;

          }

          return;

        }

        if (data.success !== true) {

          throw new Error('Risposta non valida');

        }

        const aggiornato = data.documento;
        const modificato = data.modificato;

        const revisioneCorretta = modificato === true

          ? aggiornato?.revisione === d.revisione + 1 &&
            data.metodo_verifica === 'manuale'

          : modificato === false &&
            esito === d.stato_verifica &&
            (
              esito === 'da_verificare' ||
              (pdf && esito === 'non_disponibile')
            ) &&
            aggiornato?.revisione === d.revisione;

        const dataCorretta = esito === 'da_verificare'

          ? aggiornato?.verificato_il === null

          : typeof aggiornato?.verificato_il === 'string' &&
            Number.isFinite(Date.parse(aggiornato.verificato_il));

        const origineCorretta = pdf

          ? data.richieste_cloudflare === 0 &&
            (
              modificato === false ||
              aggiornato?.azienda_id === d.azienda_id
            )

          : aggiornato?.azienda_id === d.azienda_id &&
            aggiornato?.origine === 'url' &&
            aggiornato?.url_ufficiale === d.url_ufficiale &&
            aggiornato?.versione_corrente === true &&
            aggiornato?.visibilita === 'solo_agenzia' &&
            aggiornato?.indicizzabile_ia === false &&
            (
              modificato === false ||
              data.richieste_esterne === 0
            );

        if (
          aggiornato?.id !== d.id ||
          aggiornato?.numero_versione !== d.numero_versione ||
          aggiornato?.stato_verifica !== esito ||
          !revisioneCorretta ||
          !dataCorretta ||
          !origineCorretta
        ) {

          throw new Error('Risposta incompleta o incoerente');

        }

        chiudiEditor(form);

        void elenco(
          modificato ? 'Verifica documentale registrata correttamente.' : '',
          modificato ? '' : 'Nessuna modifica da salvare.',
          pdf
        );

      } catch {

        if (valido()) {

          incerto = true;

          msg.textContent =
            'Esito non verificabile. Torna all’elenco per controllare prima di riprovare.';

        }

      } finally {

        if (valido()) {

          inCorso = false;

          stato.disabled = false;
          annulla.disabled = false;
          salva.disabled = incerto;

          if (apri) apri.disabled = incerto;

          salva.textContent = 'Salva verifica';

        }

      }

    });

  }

  // CONTROLLI PRELIMINARI: L'AUTORIZZAZIONE EFFETTIVA RESTA DI COMPETENZA DI SUPABASE
  function motivoCondivisioneNonDisponibile(d) {
    if (!aziende.some(a => a.id === d.azienda_id && a.stato === 'attiva')) {
      return ERRORI.azienda_non_attiva;
    }
        // I controlli temporali sono effettuati da Supabase
    // utilizzando l'orario ufficiale del server.
    const verificato = d.verificato_il ? Date.parse(d.verificato_il) : NaN;
    if (d.stato_verifica !== 'verificato' || !Number.isFinite(verificato)) {
      return ERRORI.documento_non_verificato;
    }
    const url = d.url_ufficiale;
    const urlNonValido = 'Il collegamento registrato non è valido per la condivisione.';
    if (typeof url !== 'string' || url.length > 4096 ||
        /[\\\s\u0000-\u001f\u007f-\u009f]/.test(url) ||
        !/^https:\/\/([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}([/?#].*)?$/.test(url)) {
      return urlNonValido;
    }
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return urlNonValido;
    } catch { return urlNonValido; }
    return '';
  }

  // GESTIONE DELLA VISIBILITÀ DI UN COLLEGAMENTO URL
  function editorVisibilita(d) {
    if (!attiva() || !autorizzaUscita()) return;
    if (
      d?.origine !== 'url' ||
      !Object.hasOwn(VISIBILITA_DOCUMENTO,d.visibilita) ||
      !Number.isSafeInteger(d.revisione) ||
      d.revisione < 1
    ) return;

    ++sequenza;
    area.replaceChildren();
    const form = el('form','','archivio-doc-box');
    area.append(form);

    form.append(el('h3','Gestisci visibilità'));
    riga(form,'Documento',d.titolo);
    riga(form,'Azienda mandante',nomeAzienda(d.azienda_id));
    riga(form,'Versione',d.numero_versione);
    riga(form,'Visibilità attuale',VISIBILITA_DOCUMENTO[d.visibilita]);
    mostraStatoVerifica(form,d);
    riga(form,'Validità dal',d.data_validita_dal);
    riga(form,'Validità al',d.data_validita_al);
    riga(form,'Indicizzazione IA',d.indicizzabile_ia === true ? 'Attiva (invariata)' : 'Disabilitata (invariata)');

    const motivo = motivoCondivisioneNonDisponibile(d);
    const visibilita = campo(form,'Nuova visibilità *','visibilitaDocumento','select');
    for (const [valore,etichetta] of Object.entries(VISIBILITA_DOCUMENTO)) {
      const o = el('option',etichetta);
      o.value = valore;
      o.disabled = !!motivo && valore !== 'solo_agenzia' && valore !== d.visibilita;
      visibilita.append(o);
    }
    visibilita.value = d.visibilita;
    visibilita.required = true;

    const descrizione = el('p');
    descrizione.setAttribute('role','status');
    form.append(descrizione);
        const descrizioni = {
      solo_agenzia: 'Consultabile esclusivamente dall’amministrazione dell’agenzia.',
      clienti_autorizzati: 'Consultabile dai clienti registrati e approvati, con account abilitato.'
    };
    if (motivo) {
      const avviso = el('p',motivo,'mandante-create-error');
      avviso.setAttribute('role','status');
      form.append(avviso);
    }
    form.append(el('p','La consultazione è consentita soltanto per documenti verificati, in corso di validità e di mandanti attive. La revoca nell’ecosistema non limita l’accesso diretto a un URL esterno già conosciuto.'));

    const bar = el('div','','mandante-create-actions');
    form.append(bar);
    const salva = el('button','Salva visibilità','mandante-create-button');
    salva.type = 'submit';
    const annulla = bottone('Annulla',() => {
      if (autorizzaUscita()) {
        chiudiEditor(form);
        void elenco();
      }
    });
    bar.append(salva,annulla);
    const msg = el('p','','mandante-create-error');
    msg.setAttribute('role','alert');
    form.append(msg);

    let inCorso = false;
    let incerto = false;
    function aggiornaScelta() {
      descrizione.textContent = Object.hasOwn(descrizioni,visibilita.value)
        ? descrizioni[visibilita.value] : '';
      salva.disabled = inCorso || incerto || !Object.hasOwn(VISIBILITA_DOCUMENTO,visibilita.value)
        || visibilita.value === d.visibilita
        || (visibilita.value !== 'solo_agenzia' && !!motivoCondivisioneNonDisponibile(d));
    }
    visibilita.addEventListener('change',() => {
      if (!incerto) msg.textContent = '';
      aggiornaScelta();
    });
    aggiornaScelta();
    registraEditor(form,[visibilita],() => inCorso);

    const valido = () => attiva() && form.isConnected;
    form.addEventListener('submit',async e => {
      e.preventDefault();
      if (!valido() || inCorso || incerto) return;
      msg.textContent = '';
      const scelta = visibilita.value;

      if (!Object.hasOwn(VISIBILITA_DOCUMENTO,scelta)) {
        msg.textContent = 'Seleziona una visibilità valida.';
        return;
      }
      if (scelta === d.visibilita) return;
      if (scelta !== 'solo_agenzia') {
        const impedimento = motivoCondivisioneNonDisponibile(d);
        if (impedimento) {
          msg.textContent = impedimento;
          aggiornaScelta();
          return;
        }
      }

      const conferma = scelta === 'solo_agenzia'
                ? 'Confermi il ripristino della visibilità Solo agenzia? Le future consultazioni dei clienti autorizzati saranno bloccate.'
        : 'Confermi la visibilità "' + VISIBILITA_DOCUMENTO[scelta] + '"? Confermi inoltre di essere autorizzato dalla fonte o dal titolare a condividere il collegamento con i clienti autorizzati?';
      if (!confirm(conferma)) return;

      inCorso = true;
      visibilita.disabled = true;
      annulla.disabled = true;
      salva.disabled = true;
      salva.textContent = 'Salvataggio…';

      try {
        const {data,error} = await supabase.rpc(
          'imposta_visibilita_documento_url_mandante',
          {
            p_azienda_id: d.azienda_id,
            p_documento_id: d.id,
            p_revisione_attesa: d.revisione,
            p_visibilita: scelta
          }
        );

        if (!valido()) return;
        if (error || !data) throw new Error('Esito non verificabile');

        if (data.success === false) {
          msg.textContent = data.motivo === 'url_non_valido'
            ? 'Il collegamento registrato non è valido per la condivisione.'
            : ERRORI[data.motivo] || 'Modifica della visibilità non consentita.';
          if (data.motivo === 'documento_gia_modificato' ||
              data.motivo === 'documento_non_disponibile' ||
              data.motivo === 'azienda_non_attiva' ||
              data.motivo === 'azienda_non_disponibile' ||
              data.motivo === 'documento_non_verificato' ||
              data.motivo === 'documento_non_in_validita') {
            incerto = true;
            if (data.motivo === 'azienda_non_attiva' || data.motivo === 'azienda_non_disponibile') {
              msg.textContent += ' Ricarica la pagina per aggiornare lo stato della mandante.';
            } else if (data.motivo !== 'documento_gia_modificato') {
              msg.textContent += ' Torna all’elenco per aggiornare i dati.';
            }
          }
          return;
        }

        const aggiornato = data.documento;
        const stessaVerifica = aggiornato?.verificato_il === d.verificato_il ||
          (typeof aggiornato?.verificato_il === 'string' &&
           typeof d.verificato_il === 'string' &&
           Number.isFinite(Date.parse(d.verificato_il)) &&
           Date.parse(aggiornato.verificato_il) === Date.parse(d.verificato_il));

        if (
          data.success !== true ||
          data.modificato !== true ||
          data.richieste_esterne !== 0 ||
          aggiornato?.id !== d.id ||
          aggiornato?.azienda_id !== d.azienda_id ||
          aggiornato?.origine !== 'url' ||
          aggiornato?.versione_corrente !== true ||
          aggiornato?.revisione !== d.revisione + 1 ||
          aggiornato?.numero_versione !== d.numero_versione ||
          aggiornato?.visibilita !== scelta ||
          aggiornato?.indicizzabile_ia !== d.indicizzabile_ia ||
          aggiornato?.url_ufficiale !== d.url_ufficiale ||
          aggiornato?.titolo !== d.titolo ||
          aggiornato?.categoria !== d.categoria ||
          aggiornato?.note !== d.note ||
          aggiornato?.data_validita_dal !== d.data_validita_dal ||
          aggiornato?.data_validita_al !== d.data_validita_al ||
          aggiornato?.stato_verifica !== d.stato_verifica ||
          !stessaVerifica
        ) throw new Error('Risposta incompleta o incoerente');

        chiudiEditor(form);
        
        void elenco('Visibilità documentale aggiornata correttamente.');

      } catch {
        if (valido()) {
          incerto = true;
          msg.textContent = 'Esito non verificabile. Torna all’elenco per controllare prima di riprovare.';
        }
      } finally {
        if (valido()) {
          inCorso = false;
          visibilita.disabled = incerto;
          annulla.disabled = false;
          salva.textContent = 'Salva visibilità';
          aggiornaScelta();
        }
      }
    });
  }
    // GESTIONE PROTETTA DELLA VISIBILITÀ PDF R2

  function editorVisibilitaR2(d) {

    if (
      !attiva() ||
      !autorizzaUscita() ||
      d?.origine !== 'r2' ||
      !Object.hasOwn(VISIBILITA_DOCUMENTO,d.visibilita) ||
      !Number.isSafeInteger(d.revisione) ||
      d.revisione < 1 ||
      !Number.isSafeInteger(d.numero_versione) ||
      d.numero_versione < 1
    ) return;

    const richiesta = ++sequenza;

    area.replaceChildren();

    const form = el('form','','archivio-doc-box');
    area.append(form);

    form.append(el('h3','Gestisci visibilità PDF'));

    riga(form,'Documento',d.titolo);
    riga(form,'Azienda mandante',nomeAzienda(d.azienda_id));
    riga(form,'File',d.nome_file);
    riga(form,'Versione',d.numero_versione);

    riga(
      form,
      'Visibilità attuale',
      VISIBILITA_DOCUMENTO[d.visibilita]
    );

    mostraStatoVerifica(form,d);

    riga(form,'Validità dal',d.data_validita_dal);
    riga(form,'Validità al',d.data_validita_al);

    riga(
      form,
      'Indicizzazione IA',
      d.indicizzabile_ia === true
        ? 'Attiva (invariata)'
        : 'Disabilitata (invariata)'
    );

    const visibilita = campo(
      form,
      'Nuova visibilità *',
      'visibilitaDocumento',
      'select'
    );

    for (const [valore,etichetta] of
      Object.entries(VISIBILITA_DOCUMENTO)) {

      opzione(visibilita,valore,etichetta);

    }

    visibilita.value = d.visibilita;
    visibilita.required = true;

        const descrizioni = {

      solo_agenzia:
        'Consultazione riservata all’amministrazione dell’agenzia.',

      clienti_autorizzati:
        'Consultazione destinata ai clienti registrati e approvati, quando il relativo canale sarà abilitato.'

    };

    const descrizione = el('p');

    descrizione.setAttribute('role','status');

    form.append(descrizione);

    form.append(el('p',
      'La condivisione richiede un PDF verificato, in corso di validità e appartenente a una mandante attiva. Le autorizzazioni sono controllate dal sistema.'
    ));

    const bar = el('div','','mandante-create-actions');

    form.append(bar);

    const salva = el(
      'button',
      'Salva visibilità',
      'mandante-create-button'
    );

    salva.type = 'submit';

    const annulla = bottone('Annulla',() => {

      if (autorizzaUscita()) {

        chiudiEditor(form);

        void elenco('','',true);

      }

    });

    bar.append(salva,annulla);

    const msg = el(
      'p',
      '',
      'mandante-create-error r2-lettura-error'
    );

    msg.setAttribute('role','alert');

    form.append(msg);

    let inCorso = false;
    let incerto = false;

    const valido = () =>
      attiva() &&
      richiesta === sequenza &&
      form.isConnected;

    function aggiornaDescrizione() {

      descrizione.textContent =
        Object.hasOwn(descrizioni,visibilita.value)
          ? descrizioni[visibilita.value]
          : '';

    }

    visibilita.addEventListener('change',() => {

      if (!incerto) msg.textContent = '';

      aggiornaDescrizione();

    });

    aggiornaDescrizione();

    registraEditor(
      form,
      [visibilita],
      () => inCorso
    );

    window.requestAnimationFrame(() => {

      if (!valido()) return;

      form.style.scrollMarginTop = '20px';

      form.scrollIntoView({

        behavior: window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches ? 'auto' : 'smooth',

        block: 'start'

      });

    });

    form.addEventListener('submit',async e => {

      e.preventDefault();

      if (!valido() || inCorso || incerto) return;

      msg.textContent = '';

      const scelta = visibilita.value;

      if (
        !Object.hasOwn(VISIBILITA_DOCUMENTO,scelta)
      ) {

        msg.textContent =
          'Seleziona una visibilità valida.';

        return;

      }

      if (scelta === d.visibilita) {

        chiudiEditor(form);

        void elenco(
          '',
          'Nessuna modifica da salvare.',
          true
        );

        return;

      }

      if (
        location.origin !==
        'https://agenzia-sambati-collaudo.onrender.com'
      ) {

        msg.textContent =
          'Operazione non disponibile in questo ambiente.';

        return;

      }

      const conferma = scelta === 'solo_agenzia'

        ? 'Confermi il ripristino della visibilità Solo agenzia?'

        : 'Confermi la visibilità "' +
          VISIBILITA_DOCUMENTO[scelta] +
          '" e di essere autorizzato a condividere questo PDF?';

      if (!confirm(conferma)) return;

      inCorso = true;

      visibilita.disabled = true;
      annulla.disabled = true;
      salva.disabled = true;

      salva.textContent = 'Salvataggio…';

      try {

        const {data,error} = await supabase.rpc(
          'cc_imposta_visibilita_documento_r2',
          {
            p_azienda_id: d.azienda_id,
            p_documento_id: d.id,
            p_revisione_attesa: d.revisione,
            p_visibilita: scelta
          }
        );

        if (!valido()) return;

        if (error || !data) {

          throw new Error('Esito non verificabile');

        }

        if (data.success === false) {

          const erroriR2 = {

            operazione_non_abilitata:
              'La modifica della visibilità dei PDF non è ancora abilitata.',

            consultazione_clienti_non_abilitata:
              'La consultazione dei PDF per i clienti autorizzati non è ancora abilitata.',

                        consultazione_pubblica_non_abilitata:
              'La consultazione pubblica dei PDF non è ancora abilitata.',
            
            documento_non_verificato:
              'Prima di condividere il PDF è necessario verificarne il contenuto.',

            azienda_non_visibile_area_clienti:
              'La mandante non è visibile nell’area riservata clienti.',

            versione_documentale_in_sospeso:
              'È presente una nuova versione in corso o da verificare.',

            indicizzazione_ia_non_conforme:
              'Lo stato dell’indicizzazione IA non consente questa operazione.',

            risorse_non_autorizzate:
              'Modifica non consentita dai controlli sulle risorse.',

            documento_non_conforme:
              'Documento non conforme ai controlli di integrità.',

            metadati_non_validi:
              'I metadati del documento non sono conformi.',

            amministratore_non_autorizzato:
              'Autorizzazione amministrativa non disponibile.'

          };

          msg.textContent =
            (Object.hasOwn(erroriR2,data.motivo)
              ? erroriR2[data.motivo]
              : null)
            ||
            (Object.hasOwn(ERRORI,data.motivo)
              ? ERRORI[data.motivo]
              : null)
            ||
            'Modifica della visibilità non consentita.';

          if (
            data.motivo === 'documento_gia_modificato' ||
            data.motivo === 'documento_non_disponibile'
          ) {

            incerto = true;

          }

          return;

        }

        const aggiornato = data.documento;

        const stessaVerifica =
          aggiornato?.verificato_il === d.verificato_il ||
          (
            typeof aggiornato?.verificato_il === 'string' &&
            typeof d.verificato_il === 'string' &&
            Number.isFinite(Date.parse(d.verificato_il)) &&
            Date.parse(aggiornato.verificato_il) ===
              Date.parse(d.verificato_il)
          );

        if (
          data.success !== true ||
          data.modificato !== true ||
          data.richieste_cloudflare !== 0 ||
          !data.prenotazione_id ||
          aggiornato?.id !== d.id ||
          aggiornato?.azienda_id !== d.azienda_id ||
          aggiornato?.numero_versione !== d.numero_versione ||
          Number(aggiornato?.revisione) !== d.revisione + 1 ||
          aggiornato?.visibilita !== scelta ||
          aggiornato?.stato_verifica !== d.stato_verifica ||
          aggiornato?.indicizzabile_ia !== d.indicizzabile_ia ||
          !stessaVerifica
        ) {

          throw new Error('Risposta non conforme');

        }

        chiudiEditor(form);

        void elenco(
          'Visibilità del PDF aggiornata correttamente.',
          '',
          true
        );

      } catch {

        if (valido()) {

          incerto = true;

          msg.textContent =
            'Esito non verificabile. Torna all’elenco per controllare prima di riprovare.';

        }

      } finally {

        if (valido()) {

          inCorso = false;
          visibilita.disabled = incerto;
          annulla.disabled = false;
          salva.disabled = incerto;
          salva.textContent = 'Salva visibilità';

        }

      }

    });

  }
    function editorCaricamentoR2(documento = null) {

    if (!attiva() || !autorizzaUscita()) return;

    const nuovaVersione = documento !== null;

    if (!aziende.some(a =>
      a.stato === 'attiva' &&
      (!azienda || a.id === azienda.id) &&
      (!nuovaVersione || a.id === documento.azienda_id)
    )) return;

    if (nuovaVersione && (

      documento.origine !== 'r2' ||

      documento.visibilita !== 'solo_agenzia' ||

      documento.indicizzabile_ia !== false ||

      !Number.isSafeInteger(documento.numero_versione) ||

      documento.numero_versione <= 0 ||

      documento.numero_versione >= 2147483647 ||

      !Number.isSafeInteger(documento.revisione) ||

      documento.revisione < documento.numero_versione ||

      documento.revisione >= Number.MAX_SAFE_INTEGER

    )) return;

    const richiesta = ++sequenza;

    area.replaceChildren();

    montaCaricamentoDocumentoR2({
      area,
      supabase,
      aziende,
      azienda,
      documento,
      filtroAzienda,
      filtroCategoria,
      categorie: CATEGORIE,
      attiva: () => attiva() && richiesta === sequenza,
      autorizzaUscita,
      registraEditor,
      chiudiEditor,
      tornaElenco: () => { void elenco('','',true); },

      completato: metadati => {

        if (!attiva() || richiesta !== sequenza) return;

        if (filtroAzienda && filtroAzienda !== metadati.azienda_id) {
          filtroAzienda = metadati.azienda_id;
        }

        if (filtroCategoria && filtroCategoria !== metadati.categoria) {
          filtroCategoria = metadati.categoria;
        }

        pagina = 0;

        void elenco(nuovaVersione
          ? 'Nuova versione registrata correttamente.'
          : 'Documento caricato correttamente.');

        if (!nuovaVersione) {
          aggiornaContatore?.();
        }

      },

      ui: {
        el,
        bottone,
        campo,
        opzione,
        selectAziende
      }
    });

    if (nuovaVersione) {

      const form = area.querySelector('form');

      window.requestAnimationFrame(() => {

        if (!attiva() ||
            richiesta !== sequenza ||
            !form?.isConnected) return;

        form.style.scrollMarginTop = '20px';

        form.scrollIntoView({
          behavior: window.matchMedia(
            '(prefers-reduced-motion: reduce)'
          ).matches ? 'auto' : 'smooth',
          block: 'start'
        });

      });

    }

  }
    // MODIFICA PROTETTA DEI METADATI PDF R2

  function editorMetadatiR2(d) {

    if (
      !attiva() ||
      !autorizzaUscita() ||
      d.origine !== 'r2' ||
      d.visibilita !== 'solo_agenzia' ||
      d.indicizzabile_ia !== false ||
      !aziende.some(
        a => a.id === d.azienda_id && a.stato === 'attiva'
      )
    ) return;

    const richiesta = ++sequenza;

    area.replaceChildren();

    const form = el('form','','archivio-doc-box');
    area.append(form);

    form.append(el('h3','Modifica documento PDF'));

    riga(form,'Azienda mandante',nomeAzienda(d.azienda_id));
    riga(form,'File',d.nome_file);
    riga(form,'Versione',d.numero_versione);

    const t = campo(form,'Titolo del documento *','titolo');
    t.required = true;
    t.maxLength = 250;
    t.value = d.titolo || '';

    const c = campo(form,'Categoria *','categoria','select');
    opzione(c,'','Seleziona categoria');

    for (const [k,v] of Object.entries(CATEGORIE)) {
      opzione(c,k,v);
    }

    c.required = true;
    c.value = d.categoria;

    const dal = campo(form,'Validità dal','dal','date');
    dal.value = d.data_validita_dal || '';

    const al = campo(form,'Validità al','al','date');
    al.value = d.data_validita_al || '';

    const n = campo(form,'Note','note','textarea');
    n.rows = 4;
    n.maxLength = 5000;
    n.value = d.note || '';

    form.append(el(
      'p',
      'Il file PDF e il numero di versione rimarranno invariati.'
    ));

    form.append(el(
      'p',
      'Dopo una modifica, il documento dovrà essere nuovamente verificato.'
    ));

    const bar = el('div','','mandante-create-actions');
    form.append(bar);

    const salva = el(
      'button',
      'Salva modifiche',
      'mandante-create-button'
    );

    salva.type = 'submit';

    const annulla = bottone('Annulla',() => {
      if (autorizzaUscita()) {
        chiudiEditor(form);
        void elenco('','',true);
      }
    });

    bar.append(salva,annulla);

        const msg = el('p','','mandante-create-error r2-lettura-error');
    msg.setAttribute('role','alert');
    form.append(msg);

    const campi = [t,c,dal,al,n];

    let inCorso = false;
    let incerto = false;

    registraEditor(form,campi,() => inCorso);

    const valido = () =>
      attiva() &&
      richiesta === sequenza &&
      form.isConnected;
    window.requestAnimationFrame(() => {

      if (!valido()) return;

      form.style.scrollMarginTop = '20px';

      form.scrollIntoView({
        behavior: window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches ? 'auto' : 'smooth',
        block: 'start'
      });

    });
    
    form.addEventListener('submit',async e => {

      e.preventDefault();

      if (!valido() || inCorso || incerto) return;

      msg.textContent = '';

      if (
        !t.value.trim() ||
        !Object.hasOwn(CATEGORIE,c.value) ||
        (dal.value && al.value && dal.value > al.value)
      ) {
        msg.textContent =
          'Controlla titolo, categoria e date di validità.';
        return;
      }

      const encoder = new TextEncoder();

      if (
        encoder.encode(t.value.trim()).length > 512 ||
        encoder.encode(n.value.trim()).length > 8192
      ) {
        msg.textContent =
          'Titolo o note superano il limite consentito.';
        return;
      }

      const revisione = Number(d.revisione);

      if (!Number.isSafeInteger(revisione) || revisione <= 0) {
        msg.textContent =
          'Revisione non valida. Torna all’elenco.';
        incerto = true;
        salva.disabled = true;
        return;
      }

      const parametri = {
        p_azienda_id: d.azienda_id,
        p_documento_id: d.id,
        p_revisione_attesa: revisione,
        p_titolo: t.value.trim(),
        p_categoria: c.value,
        p_note: n.value.trim() || null,
        p_dal: dal.value || null,
        p_al: al.value || null
      };

      inCorso = true;

      campi.forEach(x => x.disabled = true);
      annulla.disabled = true;
      salva.disabled = true;
      salva.textContent = 'Salvataggio…';

      try {

        const {data,error} = await supabase.rpc(
          'cc_modifica_metadati_documento_r2',
          parametri
        );

        if (!valido()) return;

        if (error || !data) {
          throw new Error('Esito non verificabile');
        }

        if (data.success === false) {

          const erroriR2 = {
            operazione_non_abilitata:
              'La modifica dei PDF non è ancora abilitata.',
            risorse_non_autorizzate:
              'Modifica non consentita dai controlli sulle risorse.',
            metadati_non_validi:
              'I metadati superano i limiti consentiti.',
            documento_non_conforme:
              'Documento non conforme ai controlli di integrità.'
          };

          msg.textContent =
            erroriR2[data.motivo] ||
            ERRORI[data.motivo] ||
            'Modifica non consentita.';

          if (
            data.motivo === 'documento_gia_modificato' ||
            data.motivo === 'documento_non_disponibile'
          ) {
            incerto = true;
          }

          return;
        }

        if (
          data.success !== true ||
          typeof data.modificato !== 'boolean' ||
          data.richieste_cloudflare !== 0 ||
          data.documento?.id !== d.id ||
          data.documento.azienda_id !== d.azienda_id ||
          data.documento.categoria !== parametri.p_categoria ||
          data.documento.numero_versione !== d.numero_versione ||
          Number(data.documento.revisione) !==
            revisione + (data.modificato ? 1 : 0) ||
          (
            data.modificato &&
            (
              !data.prenotazione_id ||
              data.documento.stato_verifica !== 'da_verificare'
            )
          )
        ) {
          throw new Error('Risposta non conforme');
        }

        chiudiEditor(form);

        if (
          filtroCategoria &&
          filtroCategoria !== data.documento.categoria
        ) {
          filtroCategoria = data.documento.categoria;
        }

        pagina = 0;

        void elenco(
          data.modificato
            ? 'Documento modificato correttamente.'
            : '',
          data.modificato
            ? ''
            : 'Nessuna modifica da salvare.',
          true
        );

      } catch {

        if (valido()) {
          incerto = true;
          msg.textContent =
            'Esito non verificabile. Torna all’elenco per controllare prima di riprovare.';
        }

      } finally {

        if (valido()) {
          inCorso = false;
          campi.forEach(x => x.disabled = false);
          annulla.disabled = false;
          salva.disabled = incerto;
          salva.textContent = 'Salva modifiche';
        }

      }

    });

  }
  function editor(azione,d=null) {
    if (!attiva() || !autorizzaUscita()) return;
    ++sequenza; area.replaceChildren();
    const form = el('form','','archivio-doc-box'); area.append(form);
    form.append(el('h3',({crea:'Collega documento',modifica:'Modifica documento',nuova_versione:'Nuova versione'})[azione]));
    const a = campo(form,'Azienda mandante *','azienda','select'); selectAziende(a,true,'Seleziona azienda');
    a.value = d?.azienda_id || azienda?.id || filtroAzienda; a.required = true; a.disabled = !!d || !!azienda;
    const t = campo(form,'Titolo *','titolo'); t.required=true;t.maxLength=250;t.value=d?.titolo||'';
    const c = campo(form,'Categoria *','categoria','select'); opzione(c,'','Seleziona categoria');
    for(const [k,v] of Object.entries(CATEGORIE)) opzione(c,k,v);
    c.required=true;c.value=d?.categoria||filtroCategoria;
    const u = campo(form,'URL ufficiale HTTPS *','url','url');u.required=true;u.maxLength=4096;u.value=d?.url_ufficiale||'';u.readOnly=azione==='modifica';
    const dal=campo(form,'Validità dal','dal','date');dal.value=d?.data_validita_dal||'';
    const al=campo(form,'Validità al','al','date');al.value=d?.data_validita_al||'';
    const n=campo(form,'Note','note','textarea');n.rows=4;n.maxLength=5000;n.value=d?.note||'';
    form.append(el('p',azione==='nuova_versione'?'La versione precedente verrà conservata come riferimento. Il contenuto remoto potrebbe cambiare anche mantenendo lo stesso URL.':'Visibilità iniziale: solo agenzia. Indicizzazione IA disabilitata. Verifica del collegamento non automatica.'));
    const bar=el('div','','mandante-create-actions');form.append(bar);
    const salva=el('button','Salva documento','mandante-create-button');salva.type='submit';
        const annulla=bottone('Annulla',()=>{if(autorizzaUscita()){chiudiEditor(form);void elenco('','',true);}});bar.append(salva,annulla);
    const msg=el('p','','mandante-create-error');msg.setAttribute('role','alert');form.append(msg);
    const campi=[a,t,c,u,dal,al,n];let inCorso=false;let incerto=false;
    registraEditor(form,campi,()=>inCorso);
    const valido=()=>attiva()&&form.isConnected;
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(!valido()||inCorso||incerto)return;
      msg.textContent='';
      if(!t.value.trim()||!a.value||!c.value||!u.value.trim()||(dal.value&&al.value&&dal.value>al.value)){msg.textContent='Controlla i campi obbligatori e le date di validità.';return;}
      if(azione==='nuova_versione'&&!confirm('Registrare una nuova versione del documento?'))return;
      const parametri={p_azione:azione,p_azienda_id:a.value,p_documento_id:d?.id||null,p_revisione_attesa:d?.revisione??null,p_titolo:t.value.trim(),p_categoria:c.value,p_url:u.value.trim(),p_note:n.value.trim()||null,p_dal:dal.value||null,p_al:al.value||null};
      inCorso=true;campi.forEach(x=>x.disabled=true);annulla.disabled=true;salva.disabled=true;salva.textContent='Salvataggio…';
      try {
        const {data,error}=await supabase.rpc('salva_documento_url_mandante',parametri);
        if(!valido())return;
        if(error||!data)throw new Error('Esito non verificabile');
        if(data.success!==true){msg.textContent=ERRORI[data.motivo]||'Salvataggio non consentito.';if(data.motivo==='documento_gia_modificato')incerto=true;return;}
        if(!data.documento?.id||data.documento.azienda_id!==parametri.p_azienda_id||(d&&data.documento.id!==d.id))throw new Error('Risposta incompleta');
        chiudiEditor(form);
        if(azione==='crea'&&data.modificato===true)aggiornaContatore?.();
        if (filtroAzienda && filtroAzienda !== data.documento.azienda_id) filtroAzienda = data.documento.azienda_id;
        if (filtroCategoria && filtroCategoria !== data.documento.categoria) filtroCategoria = data.documento.categoria;
        pagina=0;void elenco(data.modificato===false?'':'Documento salvato correttamente.',data.modificato===false?'Nessuna modifica da salvare.':'');
      } catch {if(valido()){incerto=true;msg.textContent='Esito non verificabile. Torna all’elenco per controllare prima di riprovare.';}}
      finally {if(valido()){inCorso=false;campi.forEach(x=>x.disabled=false);a.disabled=!!d||!!azienda;annulla.disabled=false;salva.disabled=incerto;salva.textContent='Salva documento';}}
    });
  }
  void inizializza();
}
