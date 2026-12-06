import { supabase } from './supabase.js';

const $ = id => document.getElementById(id);

const form = $('loginForm');
const changeForm = $('passwordChangeForm');
const message = $('message');
const passwordMessage = $('passwordMessage');

let busy = false;

function showMessage(element, text, success = false) {
    element.style.color = success ? '#16803c' : '#c0392b';
    element.textContent = text;
}

function showLogin(text = '', success = false) {
    changeForm.reset();
    changeForm.hidden = true;
    $('loginTitle').hidden = false;
    form.hidden = false;
    $('password').value = '';
    showMessage(message, text, success);
}

function showPasswordChange() {
    form.reset();
    form.hidden = true;
    $('loginTitle').hidden = true;
    changeForm.hidden = false;
    changeForm.reset();
    passwordMessage.textContent = '';
    $('currentPassword').focus();
}

async function localSignOut() {
    const { error } = await supabase.auth.signOut({
        scope: 'local'
    });

    if (error) {
        throw new Error(
            'Não foi possível encerrar a sessão.'
        );
    }
}

async function accountState() {
    const { data, error } = await supabase.rpc(
        'atma_get_my_account_state'
    );

    if (error || data?.success !== true) {
        throw new Error(
            'Não foi possível validar a situação da conta.'
        );
    }

    return data;
}

async function routeAccount(state) {

    if (
        state.active === true &&
        state.session_valid === true &&
        state.operational_access === true &&
        ['manager', 'technician'].includes(state.role)
    ) {
        location.replace(
            state.role === 'technician'
                ? './tecnico.html'
                : './index.html'
        );
        return;
    }

    if (state.password_change_allowed === true) {
        showPasswordChange();
        return;
    }

    let text = 'Conta sem autorização de acesso.';

    if (state.password_operation_pending === true) {
        text = 'Existe uma operação de senha pendente. ' +
            'Procure o administrador antes de tentar novamente.';
    } else if (state.active !== true) {
        text = 'Conta desativada. Procure o gestor.';
    } else if (state.session_valid !== true) {
        text = 'Sessão inválida. Realize um novo login.';
    }

    await localSignOut();
    showLogin(text);
}

function validPassword(value) {
    return (
        typeof value === 'string' &&
        value.length >= 6 &&
        new TextEncoder().encode(value).length <= 72 &&
        /[A-Z]/.test(value) &&
        /[a-z]/.test(value) &&
        /[0-9]/.test(value)
    );
}

form.addEventListener('submit', async event => {

    event.preventDefault();

    if (busy) return;

    busy = true;

    const button = $('loginButton');

    button.disabled = true;
    button.textContent = 'AUTENTICANDO...';
    message.textContent = '';

    try {

        const email = $('email').value.trim();
        const password = $('password').value;

        const { error } =
            await supabase.auth.signInWithPassword({
                email,
                password
            });

        $('password').value = '';

        if (error) {
            throw new Error(
                'Não foi possível autenticar. ' +
                'Verifique suas credenciais.'
            );
        }

        await routeAccount(await accountState());

    } catch (error) {

        showMessage(message, error.message);

    } finally {

        $('password').value = '';
        button.disabled = false;
        button.textContent = 'ACESSAR SISTEMA';
        busy = false;
    }
});

changeForm.addEventListener('submit', async event => {

    event.preventDefault();

    if (busy) return;

    busy = true;

    const button = $('changePasswordButton');

    button.disabled = true;
    $('cancelPasswordChange').disabled = true;
    button.textContent = 'ALTERANDO...';
    passwordMessage.textContent = '';

    let submitted = false;

    try {

        const current = $('currentPassword').value;
        const next = $('newPassword').value;
        const confirmation = $('confirmPassword').value;

        if (next !== confirmation) {
            throw new Error(
                'As novas senhas não coincidem.'
            );
        }

        if (!validPassword(next)) {
            throw new Error(
                'Utilize pelo menos 6 caracteres, ' +
                'uma letra maiúscula, uma minúscula ' +
                'e um número. Limite de 72 bytes.'
            );
        }

        if (current === next) {
            throw new Error(
                'A nova senha deve ser diferente da temporária.'
            );
        }

        const state = await accountState();

        if (state.password_change_allowed !== true) {
            await routeAccount(state);
            return;
        }

        submitted = true;

        const { data, error } =
            await supabase.functions.invoke(
                'atma-user-management',
                {
                    body: {
                        action: 'change_password',
                        current_password: current,
                        new_password: next,
                        confirm_password: confirmation
                    }
                }
            );

        if (
            error ||
            data?.success !== true ||
            data?.requires_new_login !== true
        ) {
            throw new Error(
                'Alteração de senha não confirmada.'
            );
        }

        await localSignOut();

        showLogin(
            'Senha alterada com sucesso. ' +
            'Entre com a nova senha.',
            true
        );

    } catch (error) {

        if (submitted) {

            changeForm.reset();

            try {

                await localSignOut();

                showLogin(
                    'Resultado da operação não confirmado. ' +
                    'Verifique a situação da conta antes de repetir. ' +
                    'Se necessário, procure o gestor.'
                );

            } catch {

                showMessage(
                    passwordMessage,
                    'Não foi possível confirmar a operação ' +
                    'ou encerrar a sessão. Procure o gestor.'
                );

                // Impede repeticao imediata de uma
                // operacao com resultado desconhecido.
                $('changePasswordButton').dataset.blocked = 'true';
            }

        } else {

            showMessage(passwordMessage, error.message);
        }

    } finally {

        changeForm.reset();

        button.disabled =
            button.dataset.blocked === 'true';

        $('cancelPasswordChange').disabled = false;
        button.textContent = 'ALTERAR SENHA';
        busy = false;
    }
});

$('cancelPasswordChange').addEventListener(
    'click',
    async () => {

        if (busy) return;

        busy = true;
        $('cancelPasswordChange').disabled = true;
        $('changePasswordButton').disabled = true;

        try {

            await localSignOut();

            delete $('changePasswordButton').dataset.blocked;

            showLogin();

        } catch (error) {

            showMessage(passwordMessage, error.message);

        } finally {

            busy = false;
            $('cancelPasswordChange').disabled = false;

            $('changePasswordButton').disabled =
                $('changePasswordButton').dataset.blocked === 'true';
        }
    }
);

async function restoreFirstAccess() {

    if (busy) return;

    busy = true;
    $('loginButton').disabled = true;

    try {

        const { data, error } =
            await supabase.auth.getSession();

        if (error || !data?.session) return;

        const state = await accountState();

        if (state.operational_access !== true) {
            await routeAccount(state);
        }

    } catch {

        showMessage(
            message,
            'Não foi possível verificar a sessão anterior.'
        );

    } finally {

        busy = false;
        $('loginButton').disabled = false;
    }
}

restoreFirstAccess();