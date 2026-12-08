// ============================================
// AGENZIA SAMBATI
// SISTEMA UNIVERSALE CONFERME DI SALVATAGGIO
// Versione 1.0
// ============================================

(function () {

    "use strict";


    // IMPOSTAZIONI GRAFICHE UFFICIALI

    const STILE_CONFERMA = Object.freeze({

        sfondo: '#E0F5E9',

        testo: '#16834B',

        bordo: '#16834B',

        spessoreBordo: '1px',

        raggio: '8px',

        padding: '14px',

        margine: '12px 0',

        pesoCarattere: '600'

    });


    // INDIVIDUAZIONE CONTENITORE

    function trovaContenitore(contenitore) {

        if (typeof contenitore === 'string') {

            return document.getElementById(
                contenitore
            );

        }

        return contenitore instanceof HTMLElement

            ? contenitore

            : null;

    }


    // RIMOZIONE CONFERMA PRECEDENTE

    function rimuoviConferma(contenitore) {

        const area =
            trovaContenitore(contenitore);

        if (!area) return;

        Array.from(area.children)
            .filter(elemento =>

                elemento.classList.contains(
                    'sambati-conferma-salvataggio'
                )

            )
            .forEach(elemento => elemento.remove());

    }

    // RIMOZIONE UNIVERSALE DI TUTTE LE CONFERME

    function rimuoviTutteConferme() {

        document.querySelectorAll(
            '.sambati-conferma-salvataggio'
        ).forEach(elemento => elemento.remove());

    }
    
    // VISUALIZZAZIONE CONFERMA SALVATAGGIO

    function mostraConferma(

        contenitore,

        messaggio = 'Dati salvati correttamente.',

        opzioni = {}

    ) {

        const area =
            trovaContenitore(contenitore);


        if (!area) {

            console.warn(
                'Contenitore conferma non trovato.'
            );

            return null;

        }


        // EVITA DUPLICAZIONI

        rimuoviConferma(area);


        // CREAZIONE RIQUADRO

        const conferma =
            document.createElement('div');


        conferma.className =
            'sambati-conferma-salvataggio';


        conferma.setAttribute(
            'role',
            'status'
        );

        conferma.setAttribute(
            'aria-live',
            'polite'
        );


        // APPLICAZIONE STILE UFFICIALE

        Object.assign(conferma.style, {

            backgroundColor:
                STILE_CONFERMA.sfondo,

            color:
                STILE_CONFERMA.testo,

            border:

                STILE_CONFERMA.spessoreBordo +

                ' solid ' +

                STILE_CONFERMA.bordo,

            borderRadius:
                STILE_CONFERMA.raggio,

            padding:
                STILE_CONFERMA.padding,

            margin:
                STILE_CONFERMA.margine,

            fontWeight:
                STILE_CONFERMA.pesoCarattere,

            fontFamily: 'inherit',

            fontSize: '14px',

            lineHeight: '1.5',

            boxSizing: 'border-box',

            overflowWrap: 'anywhere',

            display: 'block'

        });


        // MESSAGGIO DI CONFERMA

        conferma.textContent =

            '✓ ' +

            String(messaggio).trim();


        // INSERIMENTO NELLA PAGINA

        area.appendChild(conferma);


        // SCORRIMENTO AUTOMATICO

        if (opzioni.scorrimento !== false) {

            const posizione =
                conferma.getBoundingClientRect();

            if (

                posizione.top < 0 ||

                posizione.bottom >
                    window.innerHeight

            ) {

                const movimentoRidotto =

                    window.matchMedia(
                        '(prefers-reduced-motion: reduce)'
                    ).matches;


                conferma.scrollIntoView({

                    behavior: movimentoRidotto

                        ? 'auto'

                        : 'smooth',

                    block: 'center'

                });

            }

        }


        return conferma;

    }


    // ========================================
    // FUNZIONI PUBBLICHE DEL COMPONENTE
    // ========================================

       window.SambatiConferme = Object.freeze({

        mostra: mostraConferma,

        rimuovi: rimuoviConferma,

        rimuoviTutte: rimuoviTutteConferme

    });

})();
