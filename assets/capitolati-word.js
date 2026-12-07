// ============================================
// AGENZIA SAMBATI
// MOTORE GENERAZIONE CAPITOLATI WORD
// Versione 1.0
// ============================================

(function () {

    "use strict";

    const COLORI = {
        blu: "173F60",
        azzurro: "286A96",
        arancione: "F07824",
        grigio: "64748B",
        testo: "243746"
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


    // GENERAZIONE DOCUMENTO WORD

    async function generaWord(dati) {

        verificaDati(dati);

        const libreria = globalThis.docx;

        if (!libreria || !libreria.Packer) {

            throw new Error(
                "Libreria Word non disponibile."
            );

        }

        const {
            Document,
            Paragraph,
            TextRun,
            Header,
            Footer,
            PageNumber,
            PageBreak,
            AlignmentType,
            HeadingLevel,
            Packer
        } = libreria;


        const contenuto = [];


        // PARAGRAFO PERSONALIZZATO

        function paragrafo(valore, opzioni = {}) {

            const righe = testo(valore)
                .split(/\r\n|\r|\n/);

            return new Paragraph({

                alignment:
                    opzioni.allineamento ||
                    AlignmentType.LEFT,

                spacing: {
                    before: opzioni.prima ?? 0,
                    after: opzioni.dopo ?? 160,
                    line: 280
                },

                keepNext: opzioni.tieniConSuccessivo
                    ?? false,

                children: righe.map((riga, indice) =>

                    new TextRun({

                        text: riga,
                        break: indice > 0 ? 1 : 0,
                        font: "Arial",
                        size: opzioni.dimensione ?? 22,
                        bold: opzioni.grassetto ?? false,
                        color: opzioni.colore ||
                            COLORI.testo

                    })

                )

            });

        }


        // TITOLI DELLE SEZIONI

        function titoloSezione(valore) {

            return new Paragraph({

                heading: HeadingLevel.HEADING_1,

                keepNext: true,

                spacing: {
                    before: 360,
                    after: 200
                },

                children: [

                    new TextRun({

                        text: testo(valore),
                        font: "Arial",
                        size: 30,
                        bold: true,
                        color: COLORI.blu

                    })

                ]

            });

        }


        // CAMPI INTESTAZIONE

        function aggiungiCampo(etichetta, valore) {

            if (!testo(valore)) return;

            contenuto.push(

                new Paragraph({

                    spacing: {
                        after: 140
                    },

                    children: [

                        new TextRun({

                            text: etichetta + ": ",
                            font: "Arial",
                            size: 22,
                            bold: true,
                            color: COLORI.blu

                        }),

                        new TextRun({

                            text: testo(valore),
                            font: "Arial",
                            size: 22,
                            color: COLORI.testo

                        })

                    ]

                })

            );

        }


        // ====================================
        // COPERTINA
        // ====================================

        contenuto.push(

            paragrafo("AGENZIA SAMBATI", {

                dimensione: 38,
                grassetto: true,
                colore: COLORI.blu,
                allineamento: AlignmentType.CENTER,
                prima: 1000,
                dopo: 160

            }),

            paragrafo(
                "Connessioni. Competenze. Soluzioni.",
                {
                    dimensione: 22,
                    colore: COLORI.arancione,
                    allineamento: AlignmentType.CENTER,
                    dopo: 900
                }
            ),

            paragrafo("CAPITOLATO TECNICO", {

                dimensione: 52,
                grassetto: true,
                colore: COLORI.blu,
                allineamento: AlignmentType.CENTER,
                dopo: 400

            }),

            paragrafo(dati.titolo, {

                dimensione: 34,
                grassetto: true,
                colore: COLORI.azzurro,
                allineamento: AlignmentType.CENTER,
                dopo: 600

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


        // NUOVA PAGINA

        contenuto.push(

            new Paragraph({

                children: [
                    new PageBreak()
                ]

            })

        );


        // ====================================
        // DESCRIZIONE GENERALE
        // ====================================

        contenuto.push(

            titoloSezione("DESCRIZIONE GENERALE")

        );

        contenuto.push(

            paragrafo(
                testo(dati.descrizione) ||
                "Descrizione generale non specificata."
            )

        );


        // ====================================
        // VOCI TECNICHE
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
                            dimensione: 28,
                            grassetto: true,
                            colore: COLORI.arancione,
                            prima: 320,
                            dopo: 220,
                            tieniConSuccessivo: true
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
                        dimensione: 26,
                        grassetto: true,
                        colore: COLORI.blu,
                        prima: 220,
                        dopo: 160,
                        tieniConSuccessivo: true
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
                    dimensione: 18,
                    colore: COLORI.grigio,
                    prima: 500,
                    dopo: 200
                }

            )

        );


        // ====================================
        // CREAZIONE DOCUMENTO
        // ====================================

        const documento = new Document({

            creator: "Agenzia Sambati",

            title: testo(dati.titolo),

            description:
                "Capitolato tecnico - Agenzia Sambati",

            sections: [

                {

                    properties: {

                        page: {

                            size: {
                                width: 11906,
                                height: 16838
                            },

                            margin: {
                                top: 1440,
                                right: 1134,
                                bottom: 1440,
                                left: 1134
                            }

                        }

                    },


                    // INTESTAZIONE PAGINE

                    headers: {

                        default: new Header({

                            children: [

                                paragrafo(
                                    "AGENZIA SAMBATI",
                                    {
                                        dimensione: 20,
                                        grassetto: true,
                                        colore: COLORI.blu
                                    }
                                )

                            ]

                        })

                    },


                    // PIE DI PAGINA

                    footers: {

                        default: new Footer({

                            children: [

                                new Paragraph({

                                    alignment:
                                        AlignmentType.RIGHT,

                                    children: [

                                        new TextRun({

                                            text:

                                                "Capitolato " +

                                                numeroCapitolato(
                                                    dati.numero
                                                ) +

                                                " | Rev. " +

                                                numeroRevisione(
                                                    dati.numero_revisione
                                                ) +

                                                " | Pagina ",

                                            font: "Arial",
                                            size: 18,
                                            color: COLORI.grigio

                                        }),

                                        new TextRun({

                                            children: [
                                                PageNumber.CURRENT
                                            ],

                                            font: "Arial",
                                            size: 18

                                        })

                                    ]

                                })

                            ]

                        })

                    },

                    children: contenuto

                }

            ]

        });


        // GENERAZIONE FILE IN MEMORIA

        const blob =
            await Packer.toBlob(documento);


        const nomeFile =

            "Capitolato_" +

            numeroCapitolato(dati.numero) +

            "_Rev_" +

            numeroRevisione(
                dati.numero_revisione
            ) +

            ".docx";


        return {

            blob: blob,

            nomeFile: nomeFile

        };

    }


    // ========================================
    // DOWNLOAD DEL DOCUMENTO
    // ========================================

    async function scaricaWord(dati) {

        const risultato =
            await generaWord(dati);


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

    window.SambatiCapitolatiWord = {

        generaWord: generaWord,

        scaricaWord: scaricaWord

    };

})();
