// Agenzia Sambati — Archivio documentale condiviso (COLLAUDO)
// Gestione URL e versioni. Nessun caricamento o richiesta a servizi esterni.
const CATEGORIE = {
  cataloghi: 'Cataloghi', listini: 'Listini', schede_tecniche: 'Schede tecniche',
  manuali_installazione: 'Manuali di installazione', certificazioni: 'Certificazioni',
  documentazione_commerciale: 'Documentazione commerciale'
};
const PAGINA = 50;
const CAMPI = 'id,azienda_id,titolo,categoria,origine,url_ufficiale,nome_file,numero_versione,revisione,note,data_validita_dal,data_validita_al,visibilita,indicizzabile_ia,stato_verifica,verificato_il,caricato_il';
const ERRORI = {
  accesso_non_autorizzato: 'Accesso non autorizzato.',
  azienda_non_disponibile: 'Azienda non disponibile.',
  documento_non_disponibile: 'Documento non disponibile per questa operazione.',
  documento_gia_modificato: 'Il documento è stato aggiornato. Torna all’elenco e riaprilo.',
  documento_gia_presente: 'Questo URL è già registrato per la stessa azienda.',
  necessaria_nuova_versione: 'Per cambiare URL, utilizza Nuova versione.',
  url_non_valido: 'Inserisci un URL HTTPS valido.',
  dati_non_validi: 'Controlla titolo, categoria, note e date di validità.'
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
export function montaArchivioDocumentale({root, supabase, azienda = null, valida, autorizzaUscita, registraEditor, chiudiEditor, aggiornaContatore}) {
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
  function scorri() { window.scrollTo({top: 0, behavior: 'auto'}); }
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
  async function elenco(conferma = '', avviso = '') {
    if (!attiva()) return;
    const richiesta = ++sequenza;
    const validaRichiesta = () => attiva() && richiesta === sequenza;
    area.replaceChildren();
    const feedback = el('div'); area.append(feedback);
    if (conferma) window.SambatiConferme.mostra(feedback, conferma, {scorrimento:false});
    if (avviso) { const p = el('p',avviso); p.setAttribute('role','status'); feedback.append(p); }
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
    const aggiungi = bottone('+ Collega documento', () => editor('crea'));
    aggiungi.disabled = !aziende.some(a => a.stato === 'attiva' && (!azienda || a.id === azienda.id));
    const carica = bottone('+ Carica documento', () => {}); carica.disabled = true;
    azioni.append(aggiungi,carica,bottone('Aggiorna', () => elenco()));
    strumenti.append(el('p','Caricamenti fisici non ancora abilitati. Collegamenti registrati inizialmente solo per l’agenzia, senza indicizzazione IA.'));
    const risultati = el('div'); area.append(risultati); risultati.append(el('p','Caricamento documenti…'));
    try {
      let q = supabase.from('mandanti_documenti').select(CAMPI).eq('versione_corrente',true).order('titolo').order('id');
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
        riga(box,'Versione',d.numero_versione); riga(box,'Visibilità',d.visibilita);
        riga(box,'Verifica',({da_verificare:'Da verificare',verificato:'Verificato',non_disponibile:'Non disponibile'})[d.stato_verifica] || d.stato_verifica);
        riga(box,'Validità dal',d.data_validita_dal); riga(box,'Validità al',d.data_validita_al);
        if (d.note) riga(box,'Note',d.note);
        if (d.origine === 'url') mostraUrl(box,d.url_ufficiale);
        else if (d.nome_file) riga(box,'File',d.nome_file);
        const bar = el('div','','mandante-create-actions'); box.append(bar);
        if (d.origine === 'url' && d.visibilita === 'solo_agenzia' && !d.indicizzabile_ia && aziende.some(a => a.id === d.azienda_id && a.stato === 'attiva')) {
          bar.append(bottone('Modifica',() => editor('modifica',d)),bottone('Nuova versione',() => editor('nuova_versione',d)));
        }
        bar.append(bottone('Storico versioni',() => storico(d,0)));
      }
      const nav = el('div','','mandante-create-actions'); risultati.append(nav);
      if (pagina > 0) nav.append(bottone('Precedente',() => {pagina--; void elenco();}));
      if (docs.length > PAGINA) nav.append(bottone('Successiva',() => {pagina++; void elenco();}));
    } catch { if (validaRichiesta()) {risultati.replaceChildren(); errore(risultati,'Impossibile caricare i documenti. Utilizza Aggiorna.');} }
  }
  async function storico(d,indice) {
    if (!attiva()) return;
    const richiesta = ++sequenza;
    const validaRichiesta = () => attiva() && richiesta === sequenza;
    area.replaceChildren(el('h3','Storico versioni — ' + d.titolo),bottone('Torna all’elenco',() => elenco()));
    const risultati = el('div'); area.append(risultati); risultati.append(el('p','Caricamento versioni…'));
    try {
      const {data,error} = await supabase.from('mandanti_documenti_storico').select('id,numero_versione,titolo,categoria,origine,url_ufficiale,nome_file,note,data_validita_dal,data_validita_al,stato_verifica,caricato_il,registrato_il').eq('documento_id',d.id).order('numero_versione',{ascending:false}).range(indice*PAGINA,indice*PAGINA+PAGINA);
      if (!validaRichiesta()) return;
      if (error) throw error;
      risultati.replaceChildren();
      risultati.append(el('p','Per i collegamenti URL è conservato il riferimento, non una copia immutabile del contenuto.'));
      const versioni = data || [];
      if (!versioni.length) risultati.append(el('p','Nessuna versione precedente.'));
      for (const v of versioni.slice(0,PAGINA)) {
        const box = el('div','','archivio-doc-box'); risultati.append(box);
        box.append(el('h4','Versione ' + v.numero_versione + ' — ' + v.titolo));
        riga(box,'Categoria',CATEGORIE[v.categoria] || v.categoria); riga(box,'Origine',v.origine); riga(box,'Validità dal',v.data_validita_dal); riga(box,'Validità al',v.data_validita_al); riga(box,'Note',v.note);
        riga(box,'Registrata nello storico',new Date(v.registrato_il).toLocaleString('it-IT',{timeZone:'Europe/Rome'}));
        if (v.origine === 'url') mostraUrl(box,v.url_ufficiale); else if(v.nome_file) riga(box,'File',v.nome_file);
      }
      if(indice>0) risultati.append(bottone('Precedente',()=>storico(d,indice-1)));
      if(versioni.length>PAGINA) risultati.append(bottone('Successiva',()=>storico(d,indice+1)));
    } catch {if(validaRichiesta()){risultati.replaceChildren(); errore(risultati,'Impossibile caricare lo storico.');}}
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
    const annulla=bottone('Annulla',()=>{if(autorizzaUscita()){chiudiEditor(form);void elenco();}});bar.append(salva,annulla);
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
        pagina=0;scorri();void elenco(data.modificato===false?'':'Documento salvato correttamente.',data.modificato===false?'Nessuna modifica da salvare.':'');
      } catch {if(valido()){incerto=true;msg.textContent='Esito non verificabile. Torna all’elenco per controllare prima di riprovare.';}}
      finally {if(valido()){inCorso=false;campi.forEach(x=>x.disabled=false);a.disabled=!!d||!!azienda;annulla.disabled=false;salva.disabled=incerto;salva.textContent='Salva documento';}}
    });
  }
  void inizializza();
}
