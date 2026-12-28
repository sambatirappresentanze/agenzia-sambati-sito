const VERSIONE_PDFJS = '6.5.438';

export const VERSIONE_ESTRATTORE =
  'pdfjs-6.5.438-sambati-v1';

const MAX_PDF = 20000000;
const MAX_PAGINE = 2000;
const MAX_ESTRATTI = 2000;
const MAX_TESTO = 2097152;
const MAX_PAYLOAD = 4194304;
const MAX_ELEMENTI = 250000;

const OBIETTIVO_ESTRATTO = 8192;

const HEX64 = /^[0-9a-f]{64}$/;

const encoder = new TextEncoder();

const baseLibreria = new URL(
  './vendor/pdfjs-6.5.438/',
  import.meta.url
);


// VERIFICA INTEGRITA SHA-256

async function calcolaSHA256(bytes) {

  const digest = await crypto.subtle.digest(
    'SHA-256',
    bytes
  );

  return Array.from(
    new Uint8Array(digest),
    byte => byte.toString(16).padStart(2, '0')
  ).join('');

}


// SUDDIVISIONE TESTO SENZA PERDITA
// DEI CARATTERI UNICODE

function segmentaPagina(testo) {

  const estratti = [];

  let inizio = 0;
  let posizione = 0;
  let ultimoSpazio = -1;
  let bytes = 0;

  function aggiungi(fine) {

    const contenuto =
      testo.slice(inizio, fine);

    if (/\S/u.test(contenuto)) {

      estratti.push(contenuto);

    }

  }

  while (posizione < testo.length) {

    const codice =
      testo.codePointAt(posizione);

    const carattere =
      String.fromCodePoint(codice);

    const dimensione =
      codice <= 0x7F ? 1 :
      codice <= 0x7FF ? 2 :
      codice <= 0xFFFF ? 3 : 4;

    if (
      bytes + dimensione >
      OBIETTIVO_ESTRATTO
    ) {

      const fine =
        ultimoSpazio > inizio
          ? ultimoSpazio
          : posizione;

      aggiungi(fine);

      inizio = fine;
      posizione = fine;
      ultimoSpazio = -1;
      bytes = 0;

      continue;

    }

    posizione += carattere.length;
    bytes += dimensione;

    if (/\s/u.test(carattere)) {

      ultimoSpazio = posizione;

    }

  }

  aggiungi(testo.length);

  return estratti;

}


// MOTORE CENTRALIZZATO ESTRAZIONE PDF

export async function estraiTestoPdfR2({

  pdf,

  sha256Atteso,

  dimensioneAttesa,

  signal,

  onAvanzamento

}) {

  // VALIDAZIONE PDF

  if (
    !(pdf instanceof Blob) ||

    !Number.isSafeInteger(dimensioneAttesa) ||

    dimensioneAttesa < 1 ||

    dimensioneAttesa > MAX_PDF ||

    pdf.size !== dimensioneAttesa ||

    typeof sha256Atteso !== 'string' ||

    !HEX64.test(sha256Atteso)
  ) {

    throw new Error(
      'pdf_non_conforme'
    );

  }

  signal?.throwIfAborted();

  // ACQUISIZIONE IN MEMORIA

  const bytes = new Uint8Array(
    await pdf.arrayBuffer()
  );

  signal?.throwIfAborted();

  // VERIFICA IMPRONTA DIGITALE

  const sha256 =
    await calcolaSHA256(bytes);

  if (sha256 !== sha256Atteso) {

    throw new Error(
      'integrita_pdf_non_valida'
    );

  }

  signal?.throwIfAborted();

  // CARICAMENTO LIBRERIA LOCALE
  // SOLO QUANDO NECESSARIO

  const pdfjs = await import(
    new URL(
      'build/pdf.mjs',
      baseLibreria
    ).href
  );

  if (pdfjs.version !== VERSIONE_PDFJS) {

    throw new Error(
      'versione_pdfjs_non_conforme'
    );

  }

  pdfjs.GlobalWorkerOptions.workerSrc =
    new URL(
      'build/pdf.worker.mjs',
      baseLibreria
    ).href;

  signal?.throwIfAborted();

  let task = null;

  const interrompi = () => {

    if (task) {

      void task.destroy().catch(() => {});

    }

  };

  const estratti = [];

  let totaleBytes = 0;
  let elementiElaborati = 0;
  let pagineConTesto = 0;

  try {

    // APERTURA PDF SENZA VISUALIZZAZIONE

    task = pdfjs.getDocument({

      data: bytes,

      cMapUrl: new URL(
        'web/cmaps/',
        baseLibreria
      ).href,

      cMapPacked: true,

      iccUrl: new URL(
        'web/iccs/',
        baseLibreria
      ).href,

      standardFontDataUrl: new URL(
        'web/standard_fonts/',
        baseLibreria
      ).href,

      wasmUrl: new URL(
        'web/wasm/',
        baseLibreria
      ).href,

      stopAtErrors: true,

      enableXfa: false,

      disableWorkerRendering: true,

      disableFontFace: true,

      useSystemFonts: false,

      disableRange: true,

      disableStream: true,

      disableAutoFetch: true,

      useWorkerFetch: true

    });

    signal?.addEventListener(
      'abort',
      interrompi,
      { once: true }
    );

    signal?.throwIfAborted();

    const documento =
      await task.promise;

    const numeroPagine =
      documento.numPages;

    if (
      !Number.isInteger(numeroPagine) ||

      numeroPagine < 1 ||

      numeroPagine > MAX_PAGINE
    ) {

      throw new Error(
        'numero_pagine_non_valido'
      );

    }

    // ESTRAZIONE SEQUENZIALE PER PAGINA

    for (
      let numero = 1;
      numero <= numeroPagine;
      numero++
    ) {

      signal?.throwIfAborted();

      const pagina =
        await documento.getPage(numero);

      const parti = [];

      try {

        const reader =
          pagina.streamTextContent({

            includeMarkedContent: false,

            disableNormalization: true

          }).getReader();

        let completato = false;

        try {

          while (true) {

            signal?.throwIfAborted();

            const { value, done } =
              await reader.read();

            if (done) {

              completato = true;
              break;

            }

            for (const item of value.items) {

              elementiElaborati++;

              if (
                elementiElaborati >
                MAX_ELEMENTI
              ) {

                throw new Error(
                  'estrazione_eccessivamente_complessa'
                );

              }

              if (
                typeof item.str !== 'string'
              ) {

                continue;

              }

              const parte =

                item.str +

                (item.hasEOL ? '\n' : '');

              if (
                parte.includes('\0') ||

                /[\uD800-\uDFFF]/u.test(parte)
              ) {

                throw new Error(
                  'caratteri_non_conformi'
                );

              }

              if (!parte.length) {

                continue;

              }

              totaleBytes +=
                encoder.encode(parte).byteLength;

              if (totaleBytes > MAX_TESTO) {

                throw new Error(
                  'testo_totale_eccessivo'
                );

              }

              parti.push(parte);

            }

          }

        } finally {

          if (!completato) {

            await reader.cancel()
              .catch(() => {});

          }

          reader.releaseLock();

        }

        // CONSERVAZIONE RIFERIMENTI PAGINA

        const testoPagina =
          parti.join('');

        const segmenti =
          segmentaPagina(testoPagina);

        if (segmenti.length > 0) {

          pagineConTesto++;

        }

        for (const contenuto of segmenti) {

          if (
            estratti.length >= MAX_ESTRATTI
          ) {

            throw new Error(
              'numero_estratti_eccessivo'
            );

          }

          estratti.push({

            pagina: numero,

            contenuto

          });

        }

      } finally {

        pagina.cleanup();

      }

      if (
        typeof onAvanzamento === 'function'
      ) {

        onAvanzamento({

          pagina: numero,

          totale: numeroPagine

        });

      }

    }

    signal?.throwIfAborted();

    // BLOCCO PDF SENZA TESTO ESTRAIBILE

    if (estratti.length === 0) {

      throw new Error(
        'pdf_senza_testo_estraibile'
      );

    }

    // CONTROLLO PRUDENZIALE PAYLOAD

    const payloadBytes =

      encoder.encode(
        JSON.stringify(estratti)
      ).byteLength +

      estratti.length * 8 + 16;

    if (payloadBytes > MAX_PAYLOAD) {

      throw new Error(
        'payload_estratti_eccessivo'
      );

    }

    const testoBytes = estratti.reduce(

      (totale, estratto) =>

        totale +

        encoder.encode(
          estratto.contenuto
        ).byteLength,

      0

    );

    // RISULTATO ESTRAZIONE

    return {

      success: true,

      sha256_pdf: sha256,

      versione_estrattore:
        VERSIONE_ESTRATTORE,

      numero_pagine: numeroPagine,

      pagine_con_testo: pagineConTesto,

      pagine_senza_testo:
        numeroPagine - pagineConTesto,

      numero_estratti: estratti.length,

      testo_bytes: testoBytes,

      estratti

    };

  } finally {

    signal?.removeEventListener(
      'abort',
      interrompi
    );

    if (task) {

      await task.destroy()
        .catch(() => {});

    }

  }

}
