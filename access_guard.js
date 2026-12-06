// ATMA Facilities - V9.6A: controle de acesso das interfaces administrativas.
// A autorizacao efetiva dos dados continua sendo responsabilidade do Supabase/RLS.
import { supabase } from './supabase.js';

export async function requireManager() {
    const { data, error } = await supabase.auth.getUser();
    const user = data?.user;
    if (error || !user?.id) {
        location.replace('./login.html');
        return null;
    }

    const state = await supabase.rpc(
        'atma_get_my_account_state'
    );

    if (
        state.error ||
        state.data?.success !== true ||
        state.data?.operational_access !== true ||
        state.data?.user_id !== user.id
    ) {
        location.replace('./login.html');
        return null;
    }

    const result = await supabase.from('profiles')
        .select('id, full_name, role, organization_id')
        .eq('id', user.id)
        .single();

    if (result.error || !result.data || result.data.id !== user.id ||
        !result.data.organization_id) {
        throw new Error('Não foi possível validar o perfil. Acesso bloqueado.');
    }

    const profile = result.data;
    if (profile.role === 'technician') {
        location.replace('./tecnico.html');
        return null;
    }
    if (profile.role !== 'manager') {
        location.replace('./login.html');
        return null;
    }
    return { user, profile };
}
