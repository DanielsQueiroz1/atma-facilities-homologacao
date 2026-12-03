// ATMA Facilities — ambiente exclusivo de homologação (V9.3).
import { createClient } from
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://htiqrhblsisrjbbjpvdd.supabase.co';
const SUPABASE_KEY = 'sb_publishable_SYt7R5Fw26Bv7uwZ3hfdww_MMDJ5Xnv';

export const CHECKLIST_TEMPLATE_ID = 'c0ad9c07-ba3b-45c3-90cf-6dfc4c0b8265';

// Bloqueia inicialização se a URL for trocada por outro projeto.
if (SUPABASE_URL !== 'https://htiqrhblsisrjbbjpvdd.supabase.co' ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(SUPABASE_KEY)) {
    throw new Error('Configuração de homologação inválida. Conexão bloqueada.');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
        storageKey: 'atma-homologacao-htiqrhblsisrjbbjpvdd-auth',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
    }
});
