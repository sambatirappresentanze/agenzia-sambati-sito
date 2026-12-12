// CONFIGURAZIONE CENTRALIZZATA DEGLI AMBIENTI SUPABASE

const AMBIENTI = Object.freeze({

  'https://agenzia-sambati-sito.onrender.com': {
    url: 'https://gfmhxviaqysewvyvyebf.supabase.co',
    key: 'sb_publishable_JSqE8Ic4elYRtEmuSzk2cQ_FtHFvYFC'
  },

  'https://agenzia-sambati-collaudo.onrender.com': {
    url: 'https://xaxcqyjfbftalhztwicy.supabase.co',
    key: 'sb_publishable__6IafrFAzto-vUN3FImy2w_Wq249tTD'
  }

});

// RICONOSCIMENTO AUTOMATICO DELL'AMBIENTE

const ambiente = AMBIENTI[window.location.origin];

// VALIDAZIONE CONFIGURAZIONE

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

// ESPORTAZIONE CONFIGURAZIONE

export const SUPABASE_URL = ambiente.url;

export const SUPABASE_PUBLISHABLE_KEY = ambiente.key;
