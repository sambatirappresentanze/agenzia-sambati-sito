// Agenzia Sambati - Apertura protetta dei PDF (COLLAUDO)

const ORIGINE_COLLAUDO =
  'https://agenzia-sambati-collaudo.onrender.com';

const WORKER_R2 =
  'https://sambati-letture-r2-collaudo.donato-sambati.workers.dev/leggi';

const MAX_PDF = 20 * 1024 * 1024;

const UUID =
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const HEX64 = /^[a-f0-9]{64}$/;

let aperturaInCorso = false;

const MESSAGGI = {

  lettura_disabilitata:
    'La consultazione dei PDF non è ancora abilitata.',
  
  lettura_storica_disabilitata:
    'La consultazione dei PDF storici non è ancora abilitata.',
  
  lettura_non_autorizzata:
    'Apertura del documento non autorizzata.',

  autenticazione_richiesta:
    'Accedi nuovamente alla dashboard.',

  sessione_non_valida:
    'Sessione non valida. Accedi nuovamente.',

  amministratore_non_autorizzato:
    'Autorizzazione amministrativa non disponibile.',

  servizio_non_disponibile:
    'Servizio temporaneamente non disponibile.',

  documento_non_consegnabile:
    'Il documento non può essere consegnato.'

};

function mostra(feedback, testo, errore = false) {

  if (!feedback.isConnected) return;

  feedback.hidden = false;

  feedback.className =
        errore ? 'mandante-create-error r2-lettura-error' : '';

  feedback.textContent = testo;

}

function messaggio(motivo) {

  return typeof motivo === 'string' &&
    Object.hasOwn(MESSAGGI, motivo)

    ? MESSAGGI[motivo]

    : 'Impossibile aprire il documento.';

}

function schedaDisponibile(scheda) {

  try {

    return !scheda.closed &&
      scheda.location.href === 'about:blank';

  } catch {

    return false;

  }

}

async function leggiPdf(risposta) {

  if (
    risposta.status !== 200 ||
    risposta.headers.get('Content-Type')?.split(';')[0].trim()
      !== 'application/pdf'
  ) {

    throw new Error('risposta_non_valida');

  }

  const reader = risposta.body?.getReader();

  if (!reader) throw new Error('pdf_assente');

  const parti = [];

  let totale = 0;

  try {

    while (true) {

      const {done, value} = await reader.read();

      if (done) break;

      totale += value.byteLength;

      if (totale > MAX_PDF) {

        await reader.cancel();

        throw new Error('pdf_eccessivo');

      }

      parti.push(value);

    }

  } finally {

    reader.releaseLock();

  }

  if (totale < 1) throw new Error('pdf_vuoto');

  return new Blob(parti, {
    type:'application/pdf'
  });

}
// ACQUISIZIONE PDF PROTETTA CONDIVISA

async function acquisisciPdfProtettoR2({

  supabase,

  corpo,

  attiva,

  signal,

  riferimentoTicket = false

}) {

  if (!attiva() || signal?.aborted) {

    return {

      success: false,

      motivo: 'lettura_interrotta'

    };

  }

  // RICHIESTA TICKET MONOUSO

  const { data, error } =
    await supabase.functions.invoke(

      'r2-emetti-ticket',

      { body: corpo }

    );

  if (error || data?.success !== true) {

    let esito = data;

    if (error?.context instanceof Response) {

      esito = await error.context.json()
        .catch(() => null);

    }

    return {

      success: false,

      motivo: esito?.motivo ?? null

    };

  }

  // CONTROLLO VALIDITA TICKET

  if (

    typeof data.ticket !== 'string' ||

    data.ticket.length !== 64 ||

    !HEX64.test(data.ticket) ||

    typeof data.scade_il !== 'string' ||

    !(Date.parse(data.scade_il) > Date.now() + 1000)

  ) {

    return {

      success: false,

      motivo: 'ticket_non_utilizzabile'

    };

  }

  if (!attiva() || signal?.aborted) {

    return {

      success: false,

      motivo: 'lettura_interrotta'

    };

  }

  // ACQUISIZIONE TRAMITE WORKER R2

  const timeout =
    AbortSignal.timeout(45000);

  const signalFetch = signal

    ? AbortSignal.any([signal, timeout])

    : timeout;

  const risposta = await fetch(WORKER_R2, {

    method: 'POST',

    headers: {

      'Content-Type': 'application/json'

    },

    body: JSON.stringify({

      ticket: data.ticket

    }),

    credentials: 'omit',

    cache: 'no-store',

    redirect: 'error',

    referrerPolicy: 'no-referrer',

    signal: signalFetch

  });

  if (risposta.status !== 200) {

    const esito = await risposta.json()
      .catch(() => null);

    return {

      success: false,

      motivo: esito?.motivo ?? null

    };

  }

  const pdf = await leggiPdf(risposta);

  if (!attiva() || signal?.aborted) {

    return {

      success: false,

      motivo: 'lettura_interrotta'

    };

  }

  // IMPRONTA TICKET SOLO PER INDICIZZAZIONE

  let ticketSha256 = null;

  if (riferimentoTicket) {

    const digest = await crypto.subtle.digest(

      'SHA-256',

      new TextEncoder().encode(data.ticket)

    );

    ticketSha256 = Array.from(

      new Uint8Array(digest),

      byte => byte.toString(16).padStart(2, '0')

    ).join('');

  }

  if (!attiva() || signal?.aborted) {

    return {

      success: false,

      motivo: 'lettura_interrotta'

    };

  }

  return {

    success: true,

    pdf,

    ticket_sha256: ticketSha256

  };

}
// ACQUISIZIONE PDF DESTINATO ALLA CONOSCENZA IA

export async function acquisisciDocumentoR2PerIndicizzazione({

  supabase,

  documento,

  signal,

  attiva = () => true

}) {

  // VALIDAZIONE AMBIENTE E DOCUMENTO

  if (

    location.origin !== ORIGINE_COLLAUDO ||

    documento?.origine !== 'r2' ||

    typeof documento.id !== 'string' ||

    !UUID.test(documento.id) ||

    typeof documento.azienda_id !== 'string' ||

    !UUID.test(documento.azienda_id) ||

    !Number.isSafeInteger(
      documento.numero_versione
    ) ||

    documento.numero_versione < 1 ||

    !Number.isSafeInteger(
      documento.revisione
    ) ||

    documento.revisione < 1

  ) {

    return {

      success: false,

      motivo: 'documento_non_conforme'

    };

  }

  if (!attiva() || signal?.aborted) {

    return {

      success: false,

      motivo: 'lettura_interrotta'

    };

  }

  // PROTEZIONE LETTURE CONCORRENTI

  if (aperturaInCorso) {

    return {

      success: false,

      motivo: 'lettura_gia_in_corso'

    };

  }

  aperturaInCorso = true;

  try {

    // CONTROLLO PRELIMINARE DATABASE

    const { data: stato, error } =
      await supabase.rpc(

        'cc_stato_indicizzazione_documento_r2',

        {

          p_azienda_id:
            documento.azienda_id,

          p_documento_id:
            documento.id,

          p_revisione_attesa:
            documento.revisione

        }

      );

    if (!attiva() || signal?.aborted) {

      return {

        success: false,

        motivo: 'lettura_interrotta'

      };

    }

    if (error || stato?.success !== true) {

      return {

        success: false,

        motivo: stato?.motivo ??
          'controllo_preliminare_non_riuscito'

      };

    }

    // CORRISPONDENZA DOCUMENTO E VERSIONE

    if (

      stato.documento_id !== documento.id ||

      stato.azienda_id !== documento.azienda_id ||

      stato.numero_versione !==
        documento.numero_versione ||

      stato.revisione !== documento.revisione

    ) {

      return {

        success: false,

        motivo: 'documento_gia_modificato'

      };

    }

    // PREVENZIONE ACQUISIZIONI DUPLICATE

    if (stato.gia_indicizzato === true) {

      return {

        success: true,

        riutilizzata: true,

        stato

      };

    }

    // CONTROLLO AUTORIZZAZIONE PRELIMINARE

    if (stato.puo_avviare !== true) {

      return {

        success: false,

        motivo: 'indicizzazione_non_avviabile',

        stato

      };

    }

    // VERIFICA METADATI PDF ATTESI

    if (

      typeof stato.sha256_pdf !== 'string' ||

      !HEX64.test(stato.sha256_pdf) ||

      !Number.isSafeInteger(
        stato.dimensione_bytes
      ) ||

      stato.dimensione_bytes < 1 ||

      stato.dimensione_bytes > 20000000

    ) {

      return {

        success: false,

        motivo: 'metadati_pdf_non_conformi'

      };

    }

    // ACQUISIZIONE TRAMITE PROCEDURA CONDIVISA

    const acquisizione =
      await acquisisciPdfProtettoR2({

        supabase,

        corpo: {

          documento_id: documento.id

        },

        attiva,

        signal,

        riferimentoTicket: true

      });

    if (acquisizione.success !== true) {

      return {

        success: false,

        motivo: acquisizione.motivo

      };

    }

    // CONTROLLO FINALE ACQUISIZIONE

    if (!attiva() || signal?.aborted) {

      return {

        success: false,

        motivo: 'lettura_interrotta'

      };

    }

    if (

      !(acquisizione.pdf instanceof Blob) ||

      acquisizione.pdf.size !==
        stato.dimensione_bytes ||

      typeof acquisizione.ticket_sha256 !== 'string' ||

      !HEX64.test(
        acquisizione.ticket_sha256
      )

    ) {

      return {

        success: false,

        motivo: 'acquisizione_non_conforme'

      };

    }

    // RISULTATO DESTINATO ALL'ESTRATTORE

    return {

      success: true,

      riutilizzata: false,

      stato,

      pdf: acquisizione.pdf,

      ticket_sha256:
        acquisizione.ticket_sha256

    };

  } catch {

    return {

      success: false,

      motivo: signal?.aborted

        ? 'lettura_interrotta'

        : 'acquisizione_non_riuscita'

    };

  } finally {

    aperturaInCorso = false;

  }

}
export async function apriDocumentoR2({

  supabase,
  documento,
  versioneStorica = null,
  pulsante,
  feedback,
  attiva

}) {

  if (!attiva()) return;

  const storico = versioneStorica !== null;

  // CONTROLLO AMBIENTE E DOCUMENTO

  if (
    location.origin !== ORIGINE_COLLAUDO ||
    typeof documento?.id !== 'string' ||
    documento.id.length !== 36 ||
    !UUID.test(documento.id) ||
    (!storico && documento.origine !== 'r2') ||
    (
      storico &&
      (
        versioneStorica?.origine !== 'r2' ||
        versioneStorica.documento_id !== documento.id ||
        typeof versioneStorica.id !== 'string' ||
        versioneStorica.id.length !== 36 ||
        !UUID.test(versioneStorica.id) ||
        !Number.isSafeInteger(versioneStorica.numero_versione) ||
        !Number.isSafeInteger(documento.numero_versione) ||
        versioneStorica.numero_versione < 1 ||
        versioneStorica.numero_versione >= documento.numero_versione
      )
    )
  ) {

    mostra(
      feedback,
      'Documento non disponibile per questa operazione.',
      true
    );

    return;

  }

  // INTERRUTTORE PREVENTIVO LETTURA STORICA

  const LETTURA_STORICA_ABILITATA = false;
  
  if (storico && !LETTURA_STORICA_ABILITATA) {

    mostra(
      feedback,
      'La consultazione dei PDF storici non è ancora abilitata.',
      true
    );

    return;

  }

  // PROTEZIONE CONTRO APERTURE CONCORRENTI

  if (aperturaInCorso) {

    mostra(
      feedback,
      'Attendi il completamento della lettura in corso.',
      true
    );

    return;

  }

  // APERTURA PREVENTIVA DELLA SCHEDA

  let scheda;

  try {

    scheda = window.open('about:blank', '_blank');

  } catch {

    scheda = null;

  }

  if (!scheda) {

    mostra(
      feedback,
      'Consenti l’apertura delle finestre popup per consultare il PDF.',
      true
    );

    return;

  }

  aperturaInCorso = true;

  pulsante.disabled = true;

  pulsante.textContent = 'Apertura in corso…';

  mostra(
    feedback,
    'Verifica dell’autorizzazione e del documento in corso…'
  );

  let url = null;

  let consegnato = false;

  try {

    scheda.opener = null;

    scheda.document.title = 'Apertura documento';

    if (scheda.document.body) {

      scheda.document.body.textContent =
        'Apertura protetta del PDF in corso…';

    }

       // ACQUISIZIONE PROTETTA CENTRALIZZATA

    const corpo = {

      documento_id: documento.id

    };

    if (storico) {

      corpo.versione_storica_id =
        versioneStorica.id;

    }

    const acquisizione =
      await acquisisciPdfProtettoR2({

        supabase,

        corpo,

        attiva: () =>
          attiva() &&
          schedaDisponibile(scheda)

      });

    if (acquisizione.success !== true) {

      const testo =

        acquisizione.motivo ===
          'ticket_non_utilizzabile'

          ? 'Autorizzazione temporanea non utilizzabile.'

        : acquisizione.motivo ===
          'lettura_interrotta'

          ? 'Apertura interrotta.'

        : messaggio(acquisizione.motivo);

      mostra(
        feedback,
        testo,
        true
      );

      return;

    }

    const pdf = acquisizione.pdf;
    if (!attiva() || !schedaDisponibile(scheda)) {

      mostra(
        feedback,
        'Apertura interrotta.',
        true
      );

      return;

    }
    
    // VISUALIZZAZIONE TEMPORANEA DEL PDF

    url = URL.createObjectURL(pdf);

    scheda.location.replace(url);

    consegnato = true;

    // LIBERAZIONE DELLA MEMORIA A CHIUSURA SCHEDA

    const timer = setInterval(() => {

      if (scheda.closed) {

        URL.revokeObjectURL(url);

        clearInterval(timer);

      }

    }, 5000);

    mostra(
      feedback,
      'Documento aperto in una nuova scheda.'
    );

  } catch {

    mostra(
      feedback,
      'Impossibile aprire il documento. Nessun nuovo tentativo è stato avviato.',
      true
    );

  } finally {

    if (!consegnato) {

      if (url) URL.revokeObjectURL(url);

      if (schedaDisponibile(scheda)) scheda.close();

    }

    aperturaInCorso = false;

    pulsante.disabled = false;

    pulsante.textContent = storico
  ? 'Visualizza PDF'
  : 'Apri documento';

  }

}
