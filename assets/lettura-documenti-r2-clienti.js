// Agenzia Sambati — Apertura protetta PDF clienti (COLLAUDO)

const ORIGINE_COLLAUDO =
  'https://agenzia-sambati-collaudo.onrender.com';

const WORKER_R2 =
  'https://sambati-letture-r2-clienti-collaudo.donato-sambati.workers.dev/leggi';

const MAX_PDF = 20000000;

const UUID =
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const HEX64 =
  /^[a-f0-9]{64}$/;

let aperturaInCorso = false;

const MESSAGGI = {

  lettura_disabilitata:
    'La consultazione dei PDF non è ancora abilitata.',

  lettura_non_autorizzata:
    'Il documento non è disponibile o non sei autorizzato a consultarlo.',

  autenticazione_richiesta:
    'Accedi nuovamente all’area riservata.',

  sessione_non_valida:
    'Sessione non valida. Accedi nuovamente.',

  cliente_non_autorizzato:
    'La consultazione documentale non è autorizzata per il tuo account.',

  limite_richieste_raggiunto:
    'Hai raggiunto il limite temporaneo di consultazione. Attendi prima di riprovare.',

  lettura_gia_in_corso:
    'Attendi il completamento della lettura precedente.',

  servizio_non_disponibile:
    'Servizio temporaneamente non disponibile.',

  documento_non_consegnabile:
    'Il documento non può essere consegnato.'

};

function mostra(feedback, testo, errore = false) {

  if (!feedback.isConnected) return;

  feedback.hidden = false;

  feedback.className = errore

    ? 'cliente-archivio-stato cliente-archivio-errore'

    : 'cliente-archivio-stato';

  feedback.setAttribute(
    'role',
    errore ? 'alert' : 'status'
  );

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

    risposta.headers.get('Content-Type')
      ?.split(';')[0].trim().toLowerCase()
        !== 'application/pdf'

  ) {

    if (risposta.body) await risposta.body.cancel();

    throw new Error('risposta_non_valida');

  }

  const lunghezza = risposta.headers.get(
    'Content-Length'
  );

  if (

    lunghezza !== null &&

    (

      !/^[0-9]+$/.test(lunghezza) ||

      Number(lunghezza) < 5 ||

      Number(lunghezza) > MAX_PDF

    )

  ) {

    if (risposta.body) await risposta.body.cancel();

    throw new Error('dimensione_non_valida');

  }

  const reader = risposta.body?.getReader();

  if (!reader) throw new Error('pdf_assente');

  const parti = [];

  let totale = 0;

  try {

    while (true) {

      const { done, value } = await reader.read();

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

  if (

    totale < 5 ||

    (

      lunghezza !== null &&

      totale !== Number(lunghezza)

    )

  ) {

    throw new Error('dimensione_non_corrispondente');

  }

  const pdf = new Blob(parti, {

    type: 'application/pdf'

  });

  if (await pdf.slice(0, 5).text() !== '%PDF-') {

    throw new Error('pdf_non_valido');

  }

  return pdf;

}

export async function apriDocumentoR2Cliente({

  supabase,

  documento,

  pulsante,

  feedback,

  attiva

}) {

  if (!attiva()) return;

  // CONTROLLO AMBIENTE E DOCUMENTO

  if (

    location.origin !== ORIGINE_COLLAUDO ||

    documento?.origine !== 'r2' ||

    typeof documento.id !== 'string' ||

    documento.id.length !== 36 ||

    !UUID.test(documento.id) ||

    !Number.isSafeInteger(documento.numero_versione) ||

    documento.numero_versione < 1 ||

    documento.numero_versione > 2147483647

  ) {

    mostra(

      feedback,

      'Documento non disponibile per questa operazione.',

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

  // APERTURA PREVENTIVA SCHEDA PDF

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

    // RECUPERO SESSIONE CLIENTE

    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (!attiva() || !schedaDisponibile(scheda)) {

      return;

    }

    const token = sessionData?.session?.access_token;

    if (

      sessionError ||

      typeof token !== 'string' ||

      token.length > 8185 ||

      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)

    ) {

      mostra(

        feedback,

        messaggio('sessione_non_valida'),

        true

      );

      return;

    }

    const authorization = 'Bearer ' + token;

    // RICHIESTA TICKET VINCOLATO AL CLIENTE

    const { data, error } =

      await supabase.functions.invoke(

        'r2-emetti-ticket-clienti',

        {

          headers: {

            Authorization: authorization

          },

          body: {

            documento_id: documento.id,

            numero_versione: documento.numero_versione

          }

        }

      );

    if (!attiva() || !schedaDisponibile(scheda)) {

      return;

    }

    if (error || data?.success !== true) {

      let esito = data;

      if (error?.context instanceof Response) {

        esito = await error.context.json()
          .catch(() => null);

      }

      if (attiva()) {

        mostra(

          feedback,

          messaggio(esito?.motivo),

          true

        );

      }

      return;

    }

    // CONTROLLO VALIDITA TICKET

    if (

      typeof data.ticket !== 'string' ||

      data.ticket.length !== 64 ||

      !HEX64.test(data.ticket) ||

      typeof data.scade_il !== 'string' ||

      !(Date.parse(data.scade_il) > Date.now() + 1000)

    ) {

      mostra(

        feedback,

        'Autorizzazione temporanea non utilizzabile.',

        true

      );

      return;

    }

    // CONSULTAZIONE PROTETTA TRAMITE WORKER

    const risposta = await fetch(WORKER_R2, {

      method: 'POST',

      headers: {

        'Content-Type': 'application/json',

        'Authorization': authorization

      },

      body: JSON.stringify({

        ticket: data.ticket

      }),

      credentials: 'omit',

      cache: 'no-store',

      redirect: 'error',

      referrerPolicy: 'no-referrer',

      signal: AbortSignal.timeout(45000)

    });

    if (risposta.status !== 200) {

      const esito = await risposta.json()
        .catch(() => null);

      if (attiva()) {

        mostra(

          feedback,

          messaggio(esito?.motivo),

          true

        );

      }

      return;

    }

    if (!attiva() || !schedaDisponibile(scheda)) {

      if (risposta.body) await risposta.body.cancel();

      return;

    }

    const pdf = await leggiPdf(risposta);

    if (!attiva() || !schedaDisponibile(scheda)) {

      return;

    }

    // VISUALIZZAZIONE TEMPORANEA PDF

    url = URL.createObjectURL(pdf);

    scheda.location.replace(url);

    consegnato = true;

    // LIBERAZIONE MEMORIA A CHIUSURA SCHEDA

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

    if (attiva()) {

      mostra(

        feedback,

        'Impossibile aprire il documento. Nessun nuovo tentativo è stato avviato.',

        true

      );

    }

  } finally {

    if (!consegnato) {

      if (url) URL.revokeObjectURL(url);

      if (schedaDisponibile(scheda)) scheda.close();

    }

    aperturaInCorso = false;

    pulsante.disabled = false;

    pulsante.textContent = 'Apri documento';

  }

}
