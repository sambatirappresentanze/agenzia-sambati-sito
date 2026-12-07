// ============================================
// AGENZIA SAMBATI
// MOTORE GENERAZIONE CAPITOLATI PDF
// Versione 1.0
// ============================================

(function () {

    "use strict";

    const COLORI = {
        blu: "#173F60",
        azzurro: "#286A96",
        arancione: "#F07824",
        grigio: "#64748B",
        testo: "#243746"
    };


    // PULIZIA DEI TESTI

    function testo(valore) {

        return String(valore ?? "")
            .replace(
                /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,
                ""
            )
            .trim();

    }


    // FORMATTAZIONE NUMERO CAPITOLATO

    function numeroCapitolato(valore) {

        return testo(valore).padStart(6, "0");

    }


    // FORMATTAZIONE REVISIONE

    function numeroRevisione(valore) {

        return testo(valore).padStart(2, "0");

    }


    // FORMATTAZIONE DATA

    function formattaData(valore) {

        if (!valore) return "";

        const data = new Date(valore);

        if (Number.isNaN(data.getTime())) {
            return "";
        }

        return data.toLocaleDateString("it-IT", {
            timeZone: "Europe/Rome"
        });

    }


    // VALIDAZIONE DATI DOCUMENTALI

    function verificaDati(dati) {

        if (
            !dati ||
            dati.versione_schema_esportazione !== 1 ||
            !testo(dati.titolo) ||
            !/^\d+$/.test(testo(dati.numero)) ||
            !Number.isInteger(dati.numero_revisione) ||
            dati.numero_revisione < 1 ||
            !Array.isArray(dati.voci) ||
            dati.voci.length === 0
        ) {

            throw new Error(
                "Dati del capitolato non validi."
            );

        }

    }


    // GENERAZIONE DOCUMENTO PDF

    async function generaPdf(dati) {

        verificaDati(dati);

        const libreria = globalThis.pdfMake;

        if (
            !libreria ||
            typeof libreria.createPdf !== "function"
        ) {

            throw new Error(
                "Libreria PDF non disponibile."
            );

        }


        const contenuto = [];


        // PARAGRAFO PERSONALIZZATO

        function paragrafo(valore, opzioni = {}) {

            return {

                text: testo(valore),

                fontSize:
                    opzioni.dimensione ?? 11,

                bold:
                    opzioni.grassetto ?? false,

                color:
                    opzioni.colore || COLORI.testo,

                alignment:
                    opzioni.allineamento || "left",

                margin: [
                    0,
                    opzioni.prima ?? 0,
                    0,
                    opzioni.dopo ?? 8
                ],

                headlineLevel:
                    opzioni.titolo ? 1 : 0

            };

        }


        // TITOLI DELLE SEZIONI

        function titoloSezione(valore) {

            return paragrafo(valore, {

                dimensione: 15,
                grassetto: true,
                colore: COLORI.blu,
                prima: 16,
                dopo: 10,
                titolo: true

            });

        }


        // CAMPI INTESTAZIONE

        function aggiungiCampo(etichetta, valore) {

            if (!testo(valore)) return;

            contenuto.push({

                text: [

                    {
                        text: etichetta + ": ",
                        bold: true,
                        color: COLORI.blu
                    },

                    {
                        text: testo(valore),
                        color: COLORI.testo
                    }

                ],

                fontSize: 11,

                margin: [0, 0, 0, 4]

            });

        }


        // ====================================
        // COPERTINA
        // ====================================

        contenuto.push(

            paragrafo("AGENZIA SAMBATI", {

                dimensione: 19,
                grassetto: true,
                colore: COLORI.blu,
                allineamento: "center",
                prima: 50,
                dopo: 8

            }),

            paragrafo(
                "Connessioni. Competenze. Soluzioni.",
                {
                    dimensione: 11,
                    colore: COLORI.arancione,
                    allineamento: "center",
                    dopo: 45
                }
            ),

            paragrafo("CAPITOLATO TECNICO", {

                dimensione: 26,
                grassetto: true,
                colore: COLORI.blu,
                allineamento: "center",
                dopo: 20

            }),

            paragrafo(dati.titolo, {

                dimensione: 17,
                grassetto: true,
                colore: COLORI.azzurro,
                allineamento: "center",
                dopo: 30

            })

        );


        aggiungiCampo(
            "Numero capitolato",
            numeroCapitolato(dati.numero)
        );

        aggiungiCampo(
            "Revisione",
            numeroRevisione(dati.numero_revisione)
        );

        aggiungiCampo(
            "Data di conferma",
            formattaData(dati.confermato_il)
        );

        aggiungiCampo(
            "Progetto",
            dati.nome_progetto
        );

        aggiungiCampo(
            "Tipologia di intervento",
            dati.tipologia_intervento
        );

        aggiungiCampo(
            "Indirizzo del cantiere",
            dati.indirizzo_cantiere
        );

        aggiungiCampo(
            "Committente",
            dati.committente
        );

        aggiungiCampo(
            "Progettista",
            dati.progettista
        );

        aggiungiCampo(
            "Modello",
            dati.modello?.nome
        );

        aggiungiCampo(
            "Versione modello",
            dati.modello?.numero_versione
        );


        // ====================================
        // DESCRIZIONE GENERALE
        // ====================================

        contenuto.push({

            ...titoloSezione("DESCRIZIONE GENERALE"),

            pageBreak: "before",

            margin: [0, 0, 0, 10]

        });


        contenuto.push(

            paragrafo(
                testo(dati.descrizione) ||
                "Descrizione generale non specificata."
            )

        );


        // ====================================
        // VOCI DI CAPITOLATO
        // ====================================

        contenuto.push(

            titoloSezione("VOCI DI CAPITOLATO")

        );


        let sezioneCorrente = null;


        const vociOrdinate = [...dati.voci]
            .sort(
                (a, b) =>
                    Number(a.posizione) -
                    Number(b.posizione)
            );


        for (const voce of vociOrdinate) {


            const sezione =
                testo(voce.sezione) ||
                "Voci generali";


            if (sezione !== sezioneCorrente) {

                contenuto.push(

                    paragrafo(
                        sezione.toUpperCase(),
                        {
                            dimensione: 14,
                            grassetto: true,
                            colore: COLORI.arancione,
                            prima: 12,
                            dopo: 8,
                            titolo: true
                        }
                    )

                );

                sezioneCorrente = sezione;

            }


            // NUMERO E TITOLO VOCE

            contenuto.push(

                paragrafo(

                    numeroRevisione(voce.posizione) +
                    " — " +
                    testo(voce.titolo),

                    {
                        dimensione: 13,
                        grassetto: true,
                        colore: COLORI.blu,
                        prima: 8,
                        dopo: 6,
                        titolo: true
                    }

                )

            );


            aggiungiCampo(
                "Marchio",
                voce.marchio
            );

            aggiungiCampo(
                "Codice voce",
                voce.codice_voce
            );

            aggiungiCampo(
                "Codice prodotto",
                voce.codice_prodotto
            );

            aggiungiCampo(
                "Modello prodotto",
                voce.modello_prodotto
            );


            // DESCRIZIONE TECNICA

            contenuto.push(

                paragrafo(
                    voce.descrizione_estesa
                )

            );


            // QUANTITA E UNITA DI MISURA

            if (
                voce.quantita !== null &&
                voce.quantita !== undefined
            ) {

                const quantita =
                    Number(voce.quantita)
                        .toLocaleString("it-IT", {
                            maximumFractionDigits: 4
                        });

                aggiungiCampo(
                    "Quantità",
                    quantita
                );

            }

            aggiungiCampo(
                "Unità di misura",
                voce.unita_misura
            );

            aggiungiCampo(
                "Norme e certificazioni",
                voce.norme_certificazioni
            );

        }


        // ====================================
        // NOTA FINALE
        // ====================================

        contenuto.push(

            paragrafo(

                "Documento di supporto tecnico. " +
                "La verifica progettuale, dimensionale " +
                "e normativa resta di competenza " +
                "dei professionisti incaricati.",

                {
                    dimensione: 9,
                    colore: COLORI.grigio,
                    prima: 12,
                    dopo: 5
                }

            )

        );


        // ====================================
        // IMPOSTAZIONI DOCUMENTO PDF
        // ====================================

        const documento = {

            pageSize: "A4",

            pageOrientation: "portrait",

            pageMargins: [56.7, 72, 56.7, 72],

            compress: true,

            info: {

                title: testo(dati.titolo),

                author: "Agenzia Sambati",

                subject: "Capitolato tecnico",

                creator: "Sambati Ecosystem IA"

            },


            defaultStyle: {

                font: "Roboto",

                fontSize: 11,

                color: COLORI.testo,

                lineHeight: 1.12

            },


            // INTESTAZIONE PAGINE

            header: function () {

                return {

                    text: "AGENZIA SAMBATI",

                    color: COLORI.blu,

                    bold: true,

                    fontSize: 10,

                    margin: [56.7, 30, 56.7, 0]

                };

            },


            // PIE DI PAGINA

            footer: function (pagina, totale) {

                return {

                    text:

                        "Capitolato " +

                        numeroCapitolato(dati.numero) +

                        " | Rev. " +

                        numeroRevisione(
                            dati.numero_revisione
                        ) +

                        " | Pagina " +

                        pagina +

                        " di " +

                        totale,

                    alignment: "right",

                    fontSize: 9,

                    color: COLORI.grigio,

                    margin: [56.7, 15, 56.7, 0]

                };

            },


            // CONTROLLO TITOLI A FINE PAGINA

            pageBreakBefore: function (
                nodoCorrente,
                contenitoreNodi
            ) {

                return (

                    nodoCorrente.headlineLevel === 1 &&

                    contenitoreNodi
                        .getFollowingNodesOnPage()
                        .length === 0

                );

            },


            content: contenuto

        };


        // GENERAZIONE FILE IN MEMORIA

        const blob =
            await libreria
                .createPdf(documento)
                .getBlob();


        const nomeFile =

            "Capitolato_" +

            numeroCapitolato(dati.numero) +

            "_Rev_" +

            numeroRevisione(
                dati.numero_revisione
            ) +

            ".pdf";


        return {

            blob: blob,

            nomeFile: nomeFile

        };

    }


    // ========================================
    // DOWNLOAD DEL DOCUMENTO
    // ========================================

    async function scaricaPdf(dati) {

        const risultato =
            await generaPdf(dati);


        const url =
            URL.createObjectURL(
                risultato.blob
            );


        const link =
            document.createElement("a");


        link.href = url;

        link.download =
            risultato.nomeFile;

        document.body.appendChild(link);

        try {

            link.click();

        } finally {

            link.remove();

            setTimeout(function () {

                URL.revokeObjectURL(url);

            }, 30000);

        }


        return risultato.nomeFile;

    }


    // ========================================
    // FUNZIONI PUBBLICHE DEL MOTORE
    // ========================================

    window.SambatiCapitolatiPdf = {

        generaPdf: generaPdf,

        scaricaPdf: scaricaPdf

    };

})();
