// Agenzia Sambati — Invio protetto PDF (COLLAUDO)

import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from './supabase-config.js';

const INVIO_R2_ABILITATO = false;
const INVIO_NUOVA_VERSIONE_R2_ABILITATO = false;
const ORIGINE = 'https://agenzia-sambati-collaudo.onrender.com';
const BACKEND = 'https://xaxcqyjfbftalhztwicy.supabase.co';
const MAX_PDF_BYTES = 20_000_000;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const HEX64 = /^[a-f0-9]{64}$/;

let invioInCorso = false;

function bloccato(motivo) {
  return { stato: 'bloccata', motivo };
}

function incerto() {
  return {
    stato: 'incerta',
    motivo: 'esito_operazione_non_confermato'
  };
}

async function leggiRisposta(risposta) {
  if (!/^application\/json(?:\s*;|$)/i.test(
    risposta.headers.get('Content-Type') || ''
  )) throw new Error('risposta_non_valida');

  const reader = risposta.body?.getReader();
  if (!reader) throw new Error('risposta_assente');

  const buffer = new Uint8Array(16_384);
  let totale = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (totale + value.byteLength > buffer.length) {
        await reader.cancel();
        throw new Error('risposta_eccessiva');
      }
      buffer.set(value, totale);
      totale += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true })
      .decode(buffer.subarray(0, totale))
  );
}

export async function inviaDocumentoR2({
  supabase, file, metadati, attiva
}) {
  if (typeof attiva !== 'function' || !attiva()) {
    return bloccato('operazione_non_disponibile');
  }

    const nuovaVersione =
    metadati?.azione === 'nuova_versione';

  if (
    nuovaVersione
      ? !INVIO_NUOVA_VERSIONE_R2_ABILITATO
      : !INVIO_R2_ABILITATO
  ) {
    return bloccato(
      nuovaVersione
        ? 'nuova_versione_non_abilitata'
        : 'caricamento_non_abilitato'
    );
  }

  if (location.origin !== ORIGINE ||
      SUPABASE_URL !== BACKEND ||
      typeof SUPABASE_PUBLISHABLE_KEY !== 'string' ||
      !SUPABASE_PUBLISHABLE_KEY) {
    return bloccato('ambiente_non_autorizzato');
  }

  if (!(file instanceof File) ||
      file.size < 16 || file.size > MAX_PDF_BYTES ||
      typeof metadati?.azienda_id !== 'string' ||
      !UUID.test(metadati.azienda_id)) {
    return bloccato('dati_non_validi');
  }

  if (nuovaVersione) {

    if (
      typeof metadati.documento_id !== 'string' ||
      !UUID.test(metadati.documento_id) ||
      !Number.isSafeInteger(metadati.revisione_attesa) ||
      metadati.revisione_attesa <= 0 ||
      metadati.revisione_attesa >= Number.MAX_SAFE_INTEGER
    ) {
      return bloccato('dati_nuova_versione_non_validi');
    }

  } else if (
    metadati.azione !== undefined ||
    metadati.documento_id !== undefined ||
    metadati.revisione_attesa !== undefined
  ) {
    return bloccato('dati_non_validi');
  }

  if (invioInCorso) {
    return bloccato('caricamento_in_corso');
  }

  invioInCorso = true;
  let richiestaInviata = false;
  const controller = new AbortController();
  let timeout;

  try {
    const { data, error } = await supabase.auth.getSession();
    const token = data?.session?.access_token;

    if (error || typeof token !== 'string' || !token) {
      return bloccato('sessione_non_valida');
    }

    if (!attiva()) return bloccato('operazione_non_disponibile');
    // CONTROLLO PRELIMINARE: INVIO DEI SOLI DATI NECESSARI

    timeout = setTimeout(() => controller.abort(), 10_000);

        const funzionePreliminare =
      nuovaVersione
        ? 'cc_verifica_preliminare_nuova_versione_r2'
        : 'cc_verifica_preliminare_caricamento_r2';

    const rispostaPreliminare = await fetch(
      BACKEND + '/rest/v1/rpc/' + funzionePreliminare,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          apikey: SUPABASE_PUBLISHABLE_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          p_azienda_id: metadati.azienda_id,

          p_dimensione_bytes: file.size,

          ...(nuovaVersione
            ? {
                p_documento_id: metadati.documento_id,
                p_revisione_attesa: metadati.revisione_attesa
              }
            : {})

        }),
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
        referrerPolicy: 'no-referrer'
      }
    );
    if (rispostaPreliminare.status === 401) {
      return bloccato('sessione_non_valida');
    }

    if (rispostaPreliminare.status === 403) {
      return bloccato('amministratore_non_autorizzato');
    }

    if (rispostaPreliminare.status !== 200) {
      return bloccato('servizio_non_disponibile');
    }

    const preliminare = await leggiRisposta(rispostaPreliminare);

    clearTimeout(timeout);

    if (controller.signal.aborted || !attiva()) {
      return bloccato('operazione_non_disponibile');
    }

    if (preliminare?.autorizzata !== false ||
        preliminare.prenotazione_creata !== false ||
        preliminare.richieste_cloudflare !== 0) {
      return bloccato('servizio_non_disponibile');
    }

    if (preliminare.success === false &&
        preliminare.disponibile === false &&
        typeof preliminare.motivo === 'string') {
      return bloccato(preliminare.motivo);
    }

    if (preliminare.success !== true ||
        preliminare.disponibile !== true ||
        preliminare.motivo !== 'controllo_preliminare_superato') {
      return bloccato('servizio_non_disponibile');
    }
    const corpo = new FormData();
    corpo.append('file', file, file.name);
    corpo.append('metadati', JSON.stringify(metadati));

    timeout = setTimeout(() => controller.abort(), 120_000);
    richiestaInviata = true;

    const risposta = await fetch(
      BACKEND + '/functions/v1/r2-carica-documento',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          apikey: SUPABASE_PUBLISHABLE_KEY
        },
        body: corpo,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
        referrerPolicy: 'no-referrer'
      }
    );

    const esito = await leggiRisposta(risposta);

       if (risposta.status === 200 &&
        esito?.success === true &&
        esito.ambiente === 'COLLAUDO' &&
        esito.stato === 'eseguita' &&
        esito.integrita_verificata === true &&
        esito.dimensione_bytes === file.size &&
        typeof esito.documento_id === 'string' &&
        UUID.test(esito.documento_id) &&
        typeof esito.prenotazione_id === 'string' &&
        UUID.test(esito.prenotazione_id) &&
        typeof esito.sha256 === 'string' &&
        HEX64.test(esito.sha256) &&
        esito.tentativi_cloudflare?.classe_a === 1 &&
        esito.tentativi_cloudflare?.classe_b === 1 &&

        (
          nuovaVersione
            ? (
                esito.azione === 'nuova_versione' &&
                esito.documento_id === metadati.documento_id &&
                Number.isSafeInteger(esito.numero_versione) &&
                esito.numero_versione >= 2 &&
                esito.numero_versione <= 2147483647 &&
                esito.revisione === metadati.revisione_attesa + 1 &&
                esito.numero_versione <= esito.revisione
              )
            : esito.azione === undefined
        )

    ) {
      return {
        stato: 'eseguita',
        documento_id: esito.documento_id,

        ...(nuovaVersione
          ? {
              numero_versione: esito.numero_versione,
              revisione: esito.revisione
            }
          : {})
      };
    }
            if (!risposta.ok && esito?.success === false &&
        esito.verifica_necessaria !== true &&
        esito.motivo !== 'esito_operazione_non_confermato' &&
        (
          (esito.ambiente === 'COLLAUDO' &&
           esito.scritture_documentali === false &&
           esito.richieste_cloudflare === 0) ||
          (risposta.status === 401 &&
           ['autenticazione_richiesta', 'sessione_non_valida']
             .includes(esito.motivo)) ||
          (risposta.status === 403 &&
           esito.motivo === 'amministratore_non_autorizzato')
        )) {
      return bloccato(
        typeof esito.motivo === 'string'
          ? esito.motivo : 'operazione_non_autorizzata'
      );
    }

    return incerto();

  } catch {
    return richiestaInviata
      ? incerto()
      : bloccato('servizio_non_disponibile');

  } finally {
    clearTimeout(timeout);
    invioInCorso = false;
  }
}
