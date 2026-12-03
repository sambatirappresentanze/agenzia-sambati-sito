import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://gfmhxviaqysewvyvyebf.supabase.co';

const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_JSqE8Ic4elYRtEmuSzk2cQ_FtHFvYFC';

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

export const supabasePublic = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  }
);
