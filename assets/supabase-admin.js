import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

import {
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
} from './supabase-config.js';

// CLIENT SUPABASE AMMINISTRATIVO INDIPENDENTE

export const supabaseAdmin = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'sambati-admin-auth'
    }
  }
);
