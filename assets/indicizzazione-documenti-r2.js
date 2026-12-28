import {

  acquisisciDocumentoR2PerIndicizzazione

} from './lettura-documenti-r2.js';

import {

  estraiTestoPdfR2,

  VERSIONE_ESTRATTORE

} from './estrazione-documenti-r2.js';


const ORIGINE_COLLAUDO =
  'https://agenzia-sambati-collaudo.onrender.com';

let operazioneInCorso = false;

// PREPARAZIONI TEMPORANEE IN MEMORIA

const preparazioni = new WeakMap();


// PREPARAZIONE INDICIZZAZIONE

export async function preparaIndicizzazioneDocumentoR2({

  supabase,

  documento,

  signal,

  attiva = () => true,

  onAvanzamento

}) {

  if (

    location.origin !==
      ORIGINE_COLLAUDO ||

    !attiva() ||

    signal?.aborted

  ) {

    return {

      success: false,

      motivo: 'operazione_non_disponibile'

    };

  }

  if (operazioneInCorso) {

    return {

      success: false,

      motivo: 'indicizzazione_gia_in_corso'

    };

  }

  operazioneInCorso = true;

  try {

    // ACQUISIZIONE PROTETTA

    if (
      typeof onAvanzamento === 'function'
    ) {

      onAvanzamento({

        fase: 'acquisizione'

      });

    }

    const acquisizione =
      await acquisisciDocumentoR2PerIndicizzazione({

        supabase,

        documento,

        signal,

        attiva

      });

    if (acquisizione.success !== true) {

      return acquisizione;

    }

    // RIUSO INDICE GIA ESISTENTE

    if (acquisizione.riutilizzata === true) {

      return acquisizione;

    }

    if (!attiva() || signal?.aborted) {

      return {

        success: false,

        motivo: 'lettura_interrotta'

      };

    }

    // ESTRAZIONE DETERMINISTICA

    const estrazione =
      await estraiTestoPdfR2({

        pdf: acquisizione.pdf,

        sha256Atteso:
          acquisizione.stato.sha256_pdf,

        dimensioneAttesa:
          acquisizione.stato.dimensione_bytes,

        signal,

        onAvanzamento: avanzamento => {

          if (!attiva() || signal?.aborted) {

            throw new Error(
              'lettura_interrotta'
            );

          }

          if (
            typeof onAvanzamento === 'function'
          ) {

            onAvanzamento({

              fase: 'estrazione',

              ...avanzamento

            });

          }

        }

      });

    if (!attiva() || signal?.aborted) {

      return {

        success: false,

        motivo: 'lettura_interrotta'

      };

    }

    // CONTROLLO RISULTATO ESTRATTORE

    if (

      estrazione.success !== true ||

      estrazione.sha256_pdf !==
        acquisizione.stato.sha256_pdf ||

      estrazione.versione_estrattore !==
        VERSIONE_ESTRATTORE ||

      !Array.isArray(estrazione.estratti) ||

      estrazione.estratti.length === 0 ||

      estrazione.numero_estratti !==
        estrazione.estratti.length

    ) {

      return {

        success: false,

        motivo: 'estrazione_non_conforme'

      };

    }

    // PROTEZIONE CONTRO MODIFICHE ACCIDENTALI

    const estratti = Object.freeze(

      estrazione.estratti.map(

        elemento => Object.freeze({

          pagina: elemento.pagina,

          contenuto: elemento.contenuto

        })

      )

    );

    // PREPARAZIONE DESTINATA ALLA REVISIONE

    const preparazione = Object.freeze({

      documento_id:
        acquisizione.stato.documento_id,

      azienda_id:
        acquisizione.stato.azienda_id,

      numero_versione:
        acquisizione.stato.numero_versione,

      revisione:
        acquisizione.stato.revisione,

      versione_estrattore:
        estrazione.versione_estrattore,

      numero_pagine:
        estrazione.numero_pagine,

      pagine_con_testo:
        estrazione.pagine_con_testo,

      pagine_senza_testo:
        estrazione.pagine_senza_testo,

      numero_estratti:
        estrazione.numero_estratti,

      testo_bytes:
        estrazione.testo_bytes,

      estratti

    });

    // RIFERIMENTI INTERNI ACQUISIZIONE

    preparazioni.set(

      preparazione,

      {

        ticket_sha256:
          acquisizione.ticket_sha256,

        sha256_pdf:
          estrazione.sha256_pdf

      }

    );

    return {

      success: true,

      riutilizzata: false,

      preparazione,

      registrata: false

    };

  } catch (errore) {

    const codice = errore?.message;

    return {

      success: false,

      motivo:

        signal?.aborted

          ? 'lettura_interrotta'

          : typeof codice === 'string' &&

            /^[a-z0-9_]{1,128}$/.test(codice)

            ? codice

            : 'estrazione_non_riuscita'

    };

  } finally {

    operazioneInCorso = false;

  }

}


// REGISTRAZIONE DOPO CONFERMA AMMINISTRATORE

export async function registraIndicizzazioneDocumentoR2({

  supabase,

  preparazione,

  confermata,

  signal,

  attiva = () => true

}) {

  if (

    location.origin !==
      ORIGINE_COLLAUDO ||

    !attiva() ||

    signal?.aborted ||

    confermata !== true

  ) {

    return {

      success: false,

      motivo: 'registrazione_non_confermata'

    };

  }

  // VERIFICA PREPARAZIONE INTERNA

  const riferimenti =
    preparazioni.get(preparazione);

  if (!riferimenti) {

    return {

      success: false,

      motivo: 'preparazione_non_disponibile'

    };

  }

  if (operazioneInCorso) {

    return {

      success: false,

      motivo: 'indicizzazione_gia_in_corso'

    };

  }

  operazioneInCorso = true;

  try {

    // REGISTRAZIONE PROTETTA DATABASE

    const { data, error } =
      await supabase.rpc(

        'cc_registra_indicizzazione_documento_r2',

        {

          p_azienda_id:
            preparazione.azienda_id,

          p_documento_id:
            preparazione.documento_id,

          p_numero_versione:
            preparazione.numero_versione,

          p_revisione_attesa:
            preparazione.revisione,

          p_ticket_sha256:
            riferimenti.ticket_sha256,

          p_sha256_pdf:
            riferimenti.sha256_pdf,

          p_versione_estrattore:
            preparazione.versione_estrattore,

          p_numero_pagine:
            preparazione.numero_pagine,

          p_estratti:
            preparazione.estratti

        }

      );

    if (error || !data) {

      return {

        success: false,

        motivo: 'esito_registrazione_non_verificabile'

      };

    }

    if (data.success !== true) {

      return {

        success: false,

        motivo: data.motivo ??
          'registrazione_non_riuscita',

        dettaglio: data.dettaglio ?? null

      };

    }

    // VERIFICA ESITO DATABASE

    if (

      !Number.isSafeInteger(data.indice_id) ||

      data.indice_id < 1 ||

      data.numero_versione !==
        preparazione.numero_versione ||

      typeof data.riutilizzata !== 'boolean' ||

      (

        data.riutilizzata === true

          ? data.registrazioni_estratti !== 0

          : data.registrazioni_estratti !==
              preparazione.numero_estratti

      )

    ) {

      return {

        success: false,

        motivo: 'esito_registrazione_non_verificabile'

      };

    }

    // RIMOZIONE PREPARAZIONE CONSUMATA

    preparazioni.delete(preparazione);

    return {

      success: true,

      registrata: true,

      riutilizzata: data.riutilizzata,

      indice_id: data.indice_id,

      numero_versione:
        data.numero_versione,

      registrazioni_estratti:
        data.registrazioni_estratti,

      versione_estrattore:
        data.versione_estrattore

    };

  } catch {

    return {

      success: false,

      motivo: 'esito_registrazione_non_verificabile'

    };

  } finally {

    operazioneInCorso = false;

  }

}
