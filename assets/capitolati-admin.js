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
// GESTIONE MODELLI DI CAPITOLATO
// ============================================

const CATEGORIE_MODELLI_CAPITOLATI =
    Object.freeze([

        'edilizia',

        'impiantistica',

        'fonti_rinnovabili',

        'integrato',

        'personalizzato'

    ]);


// CARICAMENTO MODELLI

export async function caricaModelliCapitolati(
    opzioni = {}
) {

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


    let query = supabase

        .from('capitolati_modelli')

        .select(

            `
            id,
            codice,
            nome,
            descrizione,
            categoria,
            numero_versione,
            stato,
            created_at,
            updated_at
            `,

            { count: 'exact' }

        );


    // FILTRO CATEGORIA

    if (

        CATEGORIE_MODELLI_CAPITOLATI
            .includes(opzioni.categoria)

    ) {

        query = query.eq(

            'categoria',

            opzioni.categoria

        );

    }


    // FILTRO STATO

    if (

        ['bozza', 'attivo', 'ritirato']
            .includes(opzioni.stato)

    ) {

        query = query.eq(

            'stato',

            opzioni.stato

        );

    }


    // RICERCA PER NOME

    const ricerca = String(
        opzioni.ricerca ?? ''
    ).trim().slice(0, 200);


    if (ricerca) {

        query = query.ilike(

            'nome',

            '%' + ricerca + '%'

        );

    }


    // ORDINAMENTO E PAGINAZIONE

    const { data, error, count } =

        await query

            .order(
                'nome',
                { ascending: true }
            )

            .order(
                'numero_versione',
                { ascending: false }
            )

            .order(
                'id',
                { ascending: true }
            )

            .range(inizio, fine);


    if (error) throw error;


    const totale = count ?? 0;


    return {

        modelli: data ?? [],

        totale: totale,

        pagina: pagina,

        elementiPerPagina: dimensione,

        totalePagine: Math.max(

            1,

            Math.ceil(totale / dimensione)

        )

    };

}


// CREAZIONE NUOVO MODELLO IN BOZZA

export async function creaModelloCapitolato(
    dati = {}
) {

    await verificaAmministratore();


    const codice = String(
        dati.codice ?? ''
    ).trim().toUpperCase();


    const nome = String(
        dati.nome ?? ''
    ).trim();


    const descrizione = String(
        dati.descrizione ?? ''
    ).trim();


    const categoria =
        dati.categoria;


    // VALIDAZIONE DATI

    if (

        !/^[A-Z0-9_-]{1,50}$/
            .test(codice)

    ) {

        throw new Error(

            'Inserire un codice valido ' +
            'di massimo 50 caratteri. ' +
            'Utilizzare lettere, numeri, ' +
            'trattini o underscore.'

        );

    }


    if (!nome || nome.length > 200) {

        throw new Error(

            'Inserire un nome valido ' +
            'di massimo 200 caratteri.'

        );

    }


    if (descrizione.length > 5000) {

        throw new Error(

            'La descrizione non può ' +
            'superare 5000 caratteri.'

        );

    }


    if (

        !CATEGORIE_MODELLI_CAPITOLATI
            .includes(categoria)

    ) {

        throw new Error(

            'Categoria modello non valida.'

        );

    }


    // SALVATAGGIO MODELLO

    const { data, error } =

        await supabase

            .from('capitolati_modelli')

            .insert({

                codice: codice,

                nome: nome,

                descrizione:
                    descrizione || null,

                categoria: categoria,

                numero_versione: 1,

                configurazione: {},

                stato: 'bozza'

            })

            .select(

                `
                id,
                codice,
                nome,
                descrizione,
                categoria,
                numero_versione,
                stato
                `

            )

            .single();


    if (error) {

        if (error.code === '23505') {

            throw new Error(

                'Esiste già un modello ' +
                'con questo codice.'

            );

        }

        throw error;

    }


    return data;

}

// ============================================
// MODIFICA MODELLO IN BOZZA
// ============================================

export async function modificaModelloCapitolato(
    modelloId,
    ultimaModifica,
    dati = {}
) {

    await verificaAmministratore();


    // VERIFICA IDENTIFICATIVO

    if (

        typeof modelloId !== 'string' ||

        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
            .test(modelloId)

    ) {

        throw new Error(
            'Identificativo modello non valido.'
        );

    }


    // VERIFICA VERSIONE DEI DATI

    if (

        !ultimaModifica ||

        Number.isNaN(
            Date.parse(ultimaModifica)
        )

    ) {

        throw new Error(
            'Ricaricare il modello prima di modificarlo.'
        );

    }


    // PREPARAZIONE DATI

    const nome = String(
        dati.nome ?? ''
    ).trim();

    const descrizione = String(
        dati.descrizione ?? ''
    ).trim();

    const categoria =
        dati.categoria;


    // VALIDAZIONE NOME

    if (!nome || nome.length > 200) {

        throw new Error(

            'Inserire un nome valido ' +
            'di massimo 200 caratteri.'

        );

    }


    // VALIDAZIONE DESCRIZIONE

    if (descrizione.length > 5000) {

        throw new Error(

            'La descrizione non può ' +
            'superare 5000 caratteri.'

        );

    }


    // VALIDAZIONE CATEGORIA

    if (

        !CATEGORIE_MODELLI_CAPITOLATI
            .includes(categoria)

    ) {

        throw new Error(
            'Categoria modello non valida.'
        );

    }


    // AGGIORNAMENTO MODELLO

    const { data, error } =

        await supabase

            .from('capitolati_modelli')

            .update({

                nome: nome,

                descrizione:
                    descrizione || null,

                categoria: categoria

            })

            .eq('id', modelloId)

            .eq('stato', 'bozza')

            .eq('updated_at', ultimaModifica)

            .select(`

                id,
                codice,
                nome,
                descrizione,
                categoria,
                numero_versione,
                stato,
                created_at,
                updated_at

            `)

            .maybeSingle();


    if (error) throw error;


    if (!data) {

        throw new Error(

            'Il modello non è più modificabile ' +
            'oppure è stato aggiornato. ' +
            'Ricaricare l’elenco e riprovare.'

        );

    }


    return data;

}

// FINE MODIFICA MODELLO IN BOZZA
// FINE GESTIONE MODELLI DI CAPITOLATO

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
