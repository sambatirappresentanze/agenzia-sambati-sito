import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://gfmhxviaqysewvyvyebf.supabase.co';

const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_JSqE8Ic4elYRtEmuSzk2cQ_FtHFvYFC';

// CONFIGURAZIONE CENTRALIZZATA DEGLI AMBIENTI

const AMBIENTI = Object.freeze({

  'https://agenzia-sambati-sito.onrender.com': {
    url: SUPABASE_URL,
    key: SUPABASE_PUBLISHABLE_KEY
  },

  'https://agenzia-sambati-collaudo.onrender.com': {
    url: 'https://xaxcqyjfbftalhztwicy.supabase.co',
    key: 'sb_publishable__6IafrFAzto-vUN3FImy2w_Wq249tTD'
  }

});

// RICONOSCIMENTO AUTOMATICO DELL'AMBIENTE

const ambiente = AMBIENTI[window.location.origin];

// PROTEZIONE CONTRO CONNESSIONI NON AUTORIZZATE

if (
  !ambiente ||
  !ambiente.url ||
  !ambiente.key ||
  !ambiente.key.startsWith('sb_publishable_')
) {
  throw new Error(
    'Configurazione Supabase non valida. Connessione bloccata.'
  );
}

// CLIENT SUPABASE AUTENTICATO

export const supabase = createClient(
  ambiente.url,
  ambiente.key
);

// CLIENT SUPABASE PUBBLICO

export const supabasePublic = createClient(
  ambiente.url,
  ambiente.key,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  }
);
