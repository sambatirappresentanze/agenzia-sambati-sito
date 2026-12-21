import { supabase } from './supabase.js';

// Tutte le pagine mandanti condividono la verifica della sessione.
// Senza sezione documentale (pagina settori) non viene importato il modulo.
export function avviaPaginaMandante({aziendaId = null, sezioneArchivio = null} = {}) {

    const userEmail = document.getElementById('userEmail');
    const logoutButton = document.getElementById('logoutButton');
    const rootArchivio = sezioneArchivio?.querySelector('#archivioDocumentiCliente') || null;
    if (sezioneArchivio && !rootArchivio) throw new Error('Contenitore documenti assente');

    let accessoVerificato = false;
    let utenteId = null;
    let uscitaInCorso = false;
    let generazioneAccesso = 0;
    let generazioneVista = 0;
    let archivio = null;

    function statoArchivio(testo,errore = false) {
      const p = document.createElement('p');
      p.className = 'cliente-archivio-stato' + (errore?' cliente-archivio-errore':'');
      p.setAttribute('role',errore?'alert':'status');
      p.textContent = testo;
      rootArchivio.replaceChildren(p);
    }

    function svuotaArchivio() {
      ++generazioneVista;
      archivio?.destroy();
      archivio = null;
      rootArchivio?.replaceChildren();
    }

    const vistaArchivioAttiva = () => accessoVerificato && !uscitaInCorso &&
      !!sezioneArchivio && !sezioneArchivio.hidden;

    function mostraVista() {
      if (!sezioneArchivio) return;
      if (!accessoVerificato || uscitaInCorso) {
        svuotaArchivio();
        if (sezioneArchivio) sezioneArchivio.hidden = true;
        return;
      }
      sezioneArchivio.hidden = false;
      if (archivio) return;

      // Il modulo e i dati vengono caricati solo nella pagina mandanti, dopo la verifica della sessione.
      const richiesta = ++generazioneVista;
      statoArchivio('Caricamento documenti…');
      import('./archivio-documenti-cliente.js')
        .then(({montaArchivioDocumentiCliente}) => {
          if (richiesta !== generazioneVista || !vistaArchivioAttiva()) return;
          archivio = montaArchivioDocumentiCliente({
            root: rootArchivio,
            supabase,
            valida: vistaArchivioAttiva,
            aziendaId,
            soloMandante: true
          });
        })
        .catch(() => {
          if (richiesta !== generazioneVista || !vistaArchivioAttiva()) return;
          statoArchivio('Impossibile aprire la documentazione. Ricarica la pagina.',true);
        });
    }

    function terminaAccesso() {
      ++generazioneAccesso;
      accessoVerificato = false;
      utenteId = null;
      svuotaArchivio();
      if (sezioneArchivio) sezioneArchivio.hidden = true;
      window.location.replace('area-riservata.html');
    }

    async function protectPage() {
      const richiesta = ++generazioneAccesso;
      try {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (richiesta !== generazioneAccesso || uscitaInCorso) return;
        if (sessionError || !sessionData?.session) {
          terminaAccesso();
          return;
        }

        const user = sessionData.session.user;
        const { data: profile, error: profileError } = await supabase
          .from('profili_utenti')
          .select('ruolo')
          .eq('id', user.id)
          .single();

        if (richiesta !== generazioneAccesso || uscitaInCorso) return;
        if (profileError || !profile || profile.ruolo !== 'cliente') {
          await supabase.auth.signOut({ scope: 'local' });
          terminaAccesso();
          return;
        }

        utenteId = user.id;
        accessoVerificato = true;
        userEmail.textContent = user.email || 'Area cliente';
        mostraVista();
      } catch {
        if (richiesta === generazioneAccesso && !uscitaInCorso) terminaAccesso();
      }
    }

    // Rimuove immediatamente la vista se la sessione termina o cambia utente.
    supabase.auth.onAuthStateChange((evento,sessione) => {
      if (evento === 'SIGNED_OUT' ||
          (utenteId && sessione?.user?.id && sessione.user.id !== utenteId)) {
        terminaAccesso();
      }
    });

    // Evita che una pagina ripristinata dalla cronologia mostri dati della sessione precedente.
    window.addEventListener('pagehide',() => {
      ++generazioneAccesso;
      accessoVerificato = false;
      utenteId = null;
      svuotaArchivio();
      if (sezioneArchivio) sezioneArchivio.hidden = true;
    });
    window.addEventListener('pageshow',e => {
      if (e.persisted) {
        mostraVista();
        void protectPage();
      }
    });

    logoutButton.addEventListener('click', async () => {
      if (uscitaInCorso) return;
      uscitaInCorso = true;
      ++generazioneAccesso;
      mostraVista();
      logoutButton.disabled = true;
      logoutButton.textContent = 'Uscita in corso...';

      try {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) throw error;
        terminaAccesso();
      } catch {
        uscitaInCorso = false;
        logoutButton.disabled = false;
        logoutButton.textContent = "↪ Esci dall'area riservata";
        alert('Non è stato possibile completare la disconnessione.');
        if (accessoVerificato) mostraVista();
        else void protectPage();
      }
    });

    mostraVista();
    void protectPage();
}
