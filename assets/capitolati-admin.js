// ============================================
// AGENZIA SAMBATI
// GESTIONE AMMINISTRATIVA CAPITOLATI
// Versione 1.0
// ============================================

import { supabase } from './supabase.js';


// CONFIGURAZIONE GENERALE

const CONFIGURAZIONE = Object.freeze({

    elementiPerPagina: 20,

    versioneModulo: "1.0",

    lingua: "it-IT",

    fusoOrario: "Europe/Rome"

});


// FORMATTAZIONE NUMERO CAPITOLATO

function formattaNumero(numero) {

    return String(numero ?? "")
        .padStart(6, "0");

}


// FORMATTAZIONE REVISIONE

function formattaRevisione(numero) {

    return String(numero ?? "")
        .padStart(2, "0");

}


// FORMATTAZIONE DATA

function formattaData(valore) {

    if (!valore) return "—";

    const data = new Date(valore);

    if (Number.isNaN(data.getTime())) {
        return "—";
    }

    return data.toLocaleDateString(

        CONFIGURAZIONE.lingua,

        {
            timeZone:
                CONFIGURAZIONE.fusoOrario
        }

    );

}


// VERIFICA AUTORIZZAZIONE AMMINISTRATORE

async function verificaAmministratore() {

    const {
        data: autorizzato,
        error
    } = await supabase.rpc('is_admin');

    if (error) throw error;

    if (autorizzato !== true) {

        throw new Error(
            "Accesso amministrativo non autorizzato."
        );

    }

}


// ============================================
// CARICAMENTO ARCHIVIO CAPITOLATI
// ============================================

async function caricaArchivio(opzioni = {}) {

    await verificaAmministratore();

    const paginaRichiesta =
        Number(opzioni.pagina ?? 1);

    const pagina =

        Number.isSafeInteger(paginaRichiesta)
        && paginaRichiesta > 0

            ? paginaRichiesta

            : 1;

    const dimensione =
        CONFIGURAZIONE.elementiPerPagina;

    const inizio =
        (pagina - 1) * dimensione;

    const fine =
        inizio + dimensione - 1;


    // LETTURA DEI SOLI CAMPI NECESSARI

    let query = supabase

        .from('capitolati')

        .select(

            `
            id,
            numero,
            titolo,
            nome_progetto,
            stato,
            numero_revisione,
            richiesta_id,
            cliente_id,
            modello_id,
            created_at,
            updated_at,
            archiviato_at
            `,

            { count: 'exact' }

        );


    // FILTRO ARCHIVIAZIONE

    if (opzioni.archiviati === true) {

        query = query.not(
            'archiviato_at',
            'is',
            null
        );

    } else {

        query = query.is(
            'archiviato_at',
            null
        );

    }


    // FILTRO STATO

    if (

        opzioni.stato === 'bozza' ||

        opzioni.stato === 'generato'

    ) {

        query = query.eq(
            'stato',
            opzioni.stato
        );

    }


    // RICERCA PER TITOLO

    const ricerca = String(
        opzioni.ricerca ?? ""
    ).trim().slice(0, 200);

    if (ricerca) {

        query = query.ilike(

            'titolo',

            '%' + ricerca + '%'

        );

    }


    // ORDINAMENTO E PAGINAZIONE

    const {
        data,
        error,
        count
    } = await query

        .order(
            'updated_at',
            { ascending: false }
        )

        .order(
            'numero',
            { ascending: false }
        )

        .range(inizio, fine);


    if (error) throw error;


    const totale = count ?? 0;


    return {

        capitolati: data ?? [],

        totale: totale,

        pagina: pagina,

        elementiPerPagina: dimensione,

        totalePagine: Math.max(

            1,

            Math.ceil(totale / dimensione)

        )

    };

}


// ============================================
// FUNZIONI ESPORTATE DAL MODULO
// ============================================

export {

    CONFIGURAZIONE,

    formattaNumero,

    formattaRevisione,

    formattaData,

    verificaAmministratore,

    caricaArchivio

};
