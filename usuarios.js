// ATMA Facilities - V17.13G.4C

import { supabase } from './supabase.js';
import { requireManager } from './access_guard.js?v=17.13f19e4c';
import { mountNotifications } from './notifications.js?v=14.7b';

const $ = id => document.getElementById(id);

const API = 'atma-user-management';
const ORIGIN = 'https://danielsqueiroz1.github.io';

let profile = null;
let users = [];
let loading = false;
let ready = false;
let closing = false;
let pageSessionBinding = null;

const roles = {
    manager: 'Gestor',
    technician: 'Técnico'
};

function message(text, error = false) {
    $('message').textContent = text;
    $('message').style.color =
        error ? '#b91c1c' : '#718096';
}

function normalize(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function controls(enabled) {

    $('refresh').disabled = !enabled;
    $('search').disabled = !enabled || !ready;
    $('roleFilter').disabled = !enabled || !ready;
    $('statusFilter').disabled = !enabled || !ready;

    // Somente abertura da previa. Envio bloqueado.
    $('newUser').disabled = closing || !profile;
}

function emptyTable(text) {

    const tbody = $('userList');

    tbody.replaceChildren();

    const cell = tbody.insertRow().insertCell();

    cell.colSpan = 6;
    cell.className = 'empty';
    cell.textContent = text;
}

function clearUsers(text) {

    ready = false;
    users = [];

    for (const id of [
        'totalUsers',
        'totalManagers',
        'totalTechnicians',
        'totalActive'
    ]) {
        $(id).textContent = '—';
    }

    emptyTable(text);
}

async function request(body, expected = pageSessionBinding) {

    const binding = await getCreationSessionBinding();

    if (closing || !sameSession(binding, expected)) {
        throw new Error('Sessão alterada.');
    }

    const { data, error } =
        await supabase.functions.invoke(
            API,
            {
                body,
                headers: {
                    Authorization: `Bearer ${binding.accessToken}`
                }
            }
        );

    const current = await getCreationSessionBinding();

    if (closing || !sameSession(current, expected)) {
        throw new Error('Sessão alterada.');
    }

    if (error || data?.success !== true) {
        throw new Error('Consulta indisponível.');
    }

    return data;
}

async function listAllUsers() {

    const result = [];
    const ids = new Set();

    let expectedTotal = null;

    // Limite preventivo: 10.000 usuários.
    for (let page = 1; page <= 200; page++) {

        const data = await request({
            action: 'list',
            page,
            limit: 50
        });

        if (
            !Array.isArray(data.users) ||
            !Number.isSafeInteger(data.total) ||
            data.total < 0 ||
            data.total > 10000 ||
            Number(data.page) !== page || data.page_size !== 50 || data.users.length > 50
        ) {
            throw new Error('Resposta inválida.');
        }

        if (expectedTotal === null) {
            expectedTotal = data.total;
        }

        if (data.total !== expectedTotal) {
            throw new Error('Listagem alterada durante consulta.');
        }

        for (const user of data.users) {

            if (
                typeof user.id !== 'string' ||
                ids.has(user.id) ||
                !['manager', 'technician'].includes(user.role) ||
                typeof user.active !== 'boolean'
            ) {
                throw new Error('Registro inválido.');
            }

            ids.add(user.id);
            result.push(user);
        }

        if (result.length === expectedTotal) {
            return result;
        }

        if (
            result.length > expectedTotal ||
            data.users.length === 0
        ) {
            throw new Error('Listagem incompleta.');
        }
    }

    throw new Error('Limite de consulta atingido.');
}

function indicators() {

    $('totalUsers').textContent = users.length;

    $('totalManagers').textContent =
        users.filter(u => u.role === 'manager').length;

    $('totalTechnicians').textContent =
        users.filter(u => u.role === 'technician').length;

    $('totalActive').textContent =
        users.filter(u => u.active === true).length;
}

function renderUsers() {

    if (!ready || closing) return;

    const search = normalize($('search').value);
    const role = $('roleFilter').value;
    const status = $('statusFilter').value;

    const filtered = users.filter(user => {

        const matchesSearch = [
            user.full_name,
            user.email
        ].some(value =>
            normalize(value).includes(search)
        );

        const matchesRole =
            !role || user.role === role;

        const matchesStatus =
            !status || String(user.active) === status;

        return matchesSearch &&
            matchesRole &&
            matchesStatus;
    });

    filtered.sort((a, b) =>
        String(a.full_name ?? '').localeCompare(
            String(b.full_name ?? ''),
            'pt-BR'
        )
    );

    const tbody = $('userList');

    tbody.replaceChildren();

    if (!filtered.length) {

        emptyTable(
            'Nenhum usuário encontrado.'
        );

    } else {

        for (const user of filtered) {

            const row = tbody.insertRow();

            const name = row.insertCell();

            name.textContent =
                user.full_name || '—';

            if (user.id === profile.id) {

                const self = document.createElement('small');

                self.className = 'self-label';
                self.textContent = 'Você';

                name.appendChild(self);
            }

            row.insertCell().textContent =
                user.email || '—';

            row.insertCell().textContent =
                roles[user.role];

            const statusCell = row.insertCell();
            const tag = document.createElement('span');

            tag.className = user.active
                ? 'tag tag-completed'
                : 'tag tag-neutral';

            tag.textContent = user.active
                ? 'Ativo'
                : 'Inativo';

            statusCell.appendChild(tag);

            row.insertCell().textContent =
                user.pending_orders ?? '—';

            const actions = row.insertCell();

            const button = document.createElement('button');

            button.type = 'button';
            button.className = 'primary user-action';
            button.textContent = 'Gerenciar';
            button.disabled = editBusy || closing;

            button.title = 'Gerenciar dados cadastrais';

            button.addEventListener('click', () => {
                openEditUser(user.id);
            });

            actions.appendChild(button);
        }
    }

    message(
        `${filtered.length} de ${users.length} usuários exibidos.`
    );
}

async function refreshUsers() {

    if (
        loading || closing || !profile ||
        editBusy || createBusy
    ) return;

    closeEditUser();

    loading = true;
    creationAuthorized = false;
    editAuthorized = false;
    activationAuthorized = false;
    resetAuthorized = false;

    clearUsers('Carregando usuários...');
    updateCreateSubmit();
    controls(false);

    message('Consultando usuários da organização...');

    try {

        const access = await requireManager();

        if (closing) return;

        if (
            !access ||
            access.profile.id !== profile.id ||
            access.profile.organization_id !==
                profile.organization_id
        ) {
            location.replace('./login.html');
            return;
        }

        creationAuthorized = false;

        const health = await request({
            action: 'health'
        });

        creationAuthorized =
            health.capabilities?.create === true;

        editAuthorized = health.capabilities?.update === true;
        activationAuthorized = health.capabilities?.activation === true;
        resetAuthorized = health.capabilities?.password_reset === true;

        if (health.capabilities?.list !== true) {
            throw new Error('Listagem indisponível.');
        }

        const records = await listAllUsers();
        const current = await getCreationSessionBinding();

        if (closing) return;

        if (!sameSession(current, pageSessionBinding)) {
            throw new Error('Sessão alterada.');
        }

        users = records;
        editUncertain = false;
        ready = true;

        indicators();
        renderUsers();

    } catch {

        creationAuthorized = false;
        editAuthorized = false;
        activationAuthorized = false;
    resetAuthorized = false;

        if (!closing) {

            clearUsers(
                'Não foi possível carregar os usuários.'
            );

            message(
                'Falha na consulta. Verifique a sessão e tente atualizar.',
                true
            );
        }

    } finally {

        loading = false;

        if (!closing) {
            controls(true);
            updateCreateSubmit();
            updateEditSubmit();
        }
    }
}

async function iniciar() {

    controls(false);

    const access = await requireManager();

    if (!access) return;

    profile = access.profile;

    const initialBinding = await getCreationSessionBinding();

    if (closing || !initialBinding) {
        location.replace('./login.html');
        return;
    }

    pageSessionBinding = {
        actorId: initialBinding.actorId,
        organizationId: initialBinding.organizationId,
        sessionId: initialBinding.sessionId
    };

    $('userName').textContent = profile.full_name;
    $('userRole').textContent = 'Gestor';

    $('reportsMenu').hidden = false;
    $('techMenu').hidden = true;

    $('loading').hidden = true;
    $('app').hidden = false;

    mountNotifications(supabase, profile);

    if (location.origin !== ORIGIN) {

        clearUsers(
            'A listagem real está disponível no ambiente publicado.'
        );

        message(
            'Ambiente local: integração protegida pela política CORS.'
        );

        controls(false);

        return;
    }

    await refreshUsers();
}

$('refresh').addEventListener('click', refreshUsers);

$('search').addEventListener('input', renderUsers);

$('roleFilter').addEventListener(
    'change',
    renderUsers
);

$('statusFilter').addEventListener(
    'change',
    renderUsers
);

$('logout').addEventListener('click', async () => {

    if (closing || editBusy || createBusy) return;

    closeEditUser(true);
    closing = true;

    $('logout').disabled = true;

    clearUsers('Encerrando sessão...');
    controls(false);

    try {

        const { error } = await supabase.auth.signOut();

        if (error) throw error;

        location.replace('./login.html');

    } catch {

        closing = false;
        $('logout').disabled = false;

        message(
            'Não foi possível encerrar a sessão.',
            true
        );

        controls(location.origin === ORIGIN);
    }
});



queueMicrotask(() => iniciar().catch(() => {

    $('app').hidden = true;
    $('loading').hidden = false;

    $('loading').textContent =
        'Não foi possível validar o acesso.';
}));

// ===== V17.13G.5A =====

// Liberacao real depende de etapa posterior.
// Nao modificar este bloqueio durante a homologacao.
const CREATE_USER_ENABLED = true;
let creationAuthorized = false;

function validateCreatePassword() {

    const password = $('createPassword').value;
    const confirmation = $('createConfirmPassword').value;

    const rules = {
        ruleLength: password.length >= 6,
        ruleUpper: /[A-Z]/.test(password),
        ruleLower: /[a-z]/.test(password),
        ruleNumber: /[0-9]/.test(password),
        ruleBytes: password.length > 0 &&
            new TextEncoder().encode(password).length <= 72,
        ruleMatch: password.length > 0 &&
            password === confirmation
    };

    for (const [id, valid] of Object.entries(rules)) {
        $(id).classList.toggle('valid', valid);
    }

    return Object.values(rules).every(Boolean);
}

function updateCreateRole() {

    $('createRoleDescription').textContent =
        $('createRole').value === 'manager'
            ? 'Acesso administrativo à organização.'
            : 'Acesso às ordens de serviço atribuídas.';
}

function resetCreateForm() {

    $('createUserForm').reset();

    $('createPassword').type = 'password';
    $('createConfirmPassword').type = 'password';

    $('saveCreateUser').disabled = true;

    updateCreateRole();
    validateCreatePassword();
}

async function openCreatePreview() {
    if (createBusy || editBusy || editOpening || $("editUserDialog").open) return;

    if (
        closing ||
        !profile ||
        profile.role !== 'manager'
    ) return;

    if (createOpening) return;
    createOpening = true;

    try {
        const binding = await getCreationSessionBinding();

        if (
            closing ||
            createBusy ||
            !sameSession(binding, pageSessionBinding)
        ) {
            return;
        }

        createSessionBinding = {
            actorId: binding.actorId,
            organizationId: binding.organizationId,
            sessionId: binding.sessionId
        };

        resetCreateForm();

        $('createUserDialog').showModal();

    } finally {
        createOpening = false;
    }

    createMessage(
        createUncertain
            ? 'Cadastro anterior requer verificação administrativa.'
            : creationAuthorized
                ? 'Preencha os dados do novo usuário.'
                : 'Cadastro temporariamente indisponível. Atualize a listagem para consultar a autorização.'
    );

    updateCreateSubmit();
}

function closeCreatePreview(force = false) {
    if (createBusy && force !== true) return;

    createSessionBinding = null;

    resetCreateForm();

    $('createUserDialog').close();
}

$('newUser').addEventListener(
    'click',
    openCreatePreview
);

$('closeCreateUser').addEventListener(
    'click',
    closeCreatePreview
);

$('cancelCreateUser').addEventListener(
    'click',
    closeCreatePreview
);

$('createUserDialog').addEventListener(
    'close',
    resetCreateForm
);

$('createRole').addEventListener(
    'change',
    updateCreateRole
);

$('createPassword').addEventListener(
    'input',
    validateCreatePassword
);

$('createConfirmPassword').addEventListener(
    'input',
    validateCreatePassword
);

$('showCreatePassword').addEventListener(
    'change',
    () => {

        const type = $('showCreatePassword').checked
            ? 'text'
            : 'password';

        $('createPassword').type = type;
        $('createConfirmPassword').type = type;
    }
);



supabase.auth.onAuthStateChange((event, session) => {

    const changed = pageSessionBinding && (
        !session ||
        session.user.id !== pageSessionBinding.actorId ||
        getCreationSessionId(session.access_token) !==
            pageSessionBinding.sessionId
    );

    if (event === 'SIGNED_OUT' || changed) {

        closing = true;
        creationAuthorized = false;
        createUncertain = true;
        pageSessionBinding = null;

        closeCreatePreview(true);
        closeEditUser(true);
        editAuthorized = false;
        clearUsers('Sessão encerrada ou alterada.');
        controls(false);

        $('app').hidden = true;

        location.replace('./login.html');
    }
});

window.addEventListener('pagehide', () => {
    closing = true;

    if (createBusy) {
        createUncertain = true;
    }

    closeCreatePreview(true);
    closeEditUser(true);
    editAuthorized = false;
});

window.addEventListener('pageshow', event => {
    if (event.persisted) {
        location.reload();
    }
});

// ===== FIM V17.13G.5A =====

// ===== V17.13G.5C.1 =====

let createBusy = false;
let createSessionBinding = null;
let createOpening = false;

function getCreationSessionId(token) {
    try {
        const part = token.split('.')[1]
            .replace(/-/g, '+')
            .replace(/_/g, '/');

        const payload = JSON.parse(
            atob(part.padEnd(
                Math.ceil(part.length / 4) * 4, '='
            ))
        );

        return typeof payload.session_id === 'string'
            ? payload.session_id
            : null;
    } catch {
        return null;
    }
}

async function getCreationSessionBinding() {
    const { data, error } =
        await supabase.auth.getSession();

    const session = data?.session;

    if (error || !session || !profile) {
        return null;
    }

    const sessionId = getCreationSessionId(
        session.access_token
    );

    if (!sessionId ||
        session.user.id !== profile.id) {
        return null;
    }

    return {
        actorId: session.user.id,
        organizationId: profile.organization_id,
        sessionId,
        accessToken: session.access_token
    };
}

function sameSession(a, b) {
    return Boolean(
        a && b &&
        a.actorId === b.actorId &&
        a.organizationId === b.organizationId &&
        a.sessionId === b.sessionId
    );
}
let createUncertain = false;

function createMessage(text) {
    $('createUserMessage').textContent = text;
}

function updateCreateSubmit() {
    const passwordValid = validateCreatePassword();

    const allowed =
        CREATE_USER_ENABLED &&
        creationAuthorized &&
        location.origin === ORIGIN &&
        profile?.role === 'manager' &&
        ready &&
        !closing &&
        !loading &&
        !createBusy &&
        !createUncertain;

    $('saveCreateUser').disabled =
        !allowed ||
        !$('createUserForm').checkValidity() ||
        !passwordValid;
}

function lockCreateForm(locked) {

    for (const field of $('createUserForm').elements) {
        field.disabled = locked;
    }

    $('closeCreateUser').disabled = locked;
    $('logout').disabled = locked || closing;

    if (!locked && !closing) {
        updateCreateSubmit();
    }
}

async function submitCreateUser(event) {

    event.preventDefault();

    if (
        !CREATE_USER_ENABLED ||
        !creationAuthorized ||
        location.origin !== ORIGIN ||
        profile?.role !== 'manager' ||
        !ready ||
        closing ||
        loading ||
        createBusy ||
        createUncertain
    ) {
        createMessage(
            'Cadastro indisponível nesta etapa.'
        );
        return;
    }

    if (
        !$('createUserForm').reportValidity() ||
        !validateCreatePassword()
    ) {
        createMessage('Confira os dados informados.');
        return;
    }

    const name = $('createName').value.trim();

    const email = $('createEmail').value
        .trim().toLowerCase();

    const phone = $('createPhone').value.trim();
    const role = $('createRole').value;

    if (
        name.length < 3 ||
        name.length > 150 ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        phone.length > 30 ||
        !['manager', 'technician'].includes(role)
    ) {
        createMessage('Dados cadastrais inválidos.');
        return;
    }

    if (
        users.some(user =>
            String(user.email ?? '')
                .trim().toLowerCase() === email
        )
    ) {
        createMessage(
            'Este e-mail já consta na lista de usuários.'
        );
        return;
    }

    createBusy = true;

    lockCreateForm(true);

    createMessage('Validando autorização...');

    let requestStarted = false;
    let requestId = null;
    let confirmed = false;

    try {

        const access = await requireManager();

        if (
            closing ||
            !access ||
            access.profile.id !== profile.id ||
            access.profile.organization_id !==
                profile.organization_id
        ) {
            throw new Error('access');
        }

        creationAuthorized = false;

        const health = await request({
            action: 'health'
        });

        creationAuthorized =
            health.capabilities?.create === true;

        if (
            closing ||
            health.capabilities?.create !== true
        ) {
            throw new Error('unavailable');
        }

        if (
            closing ||
            !$('createUserDialog').open ||
            $('createName').value.trim() !== name ||
            $('createEmail').value.trim().toLowerCase() !== email ||
            $('createPhone').value.trim() !== phone ||
            $('createRole').value !== role ||
            !validateCreatePassword()
        ) {
            throw new Error('form_changed');
        }

        createMessage('Processando cadastro...');

        const binding = await getCreationSessionBinding();

        if (
            closing ||
            !$('createUserDialog').open ||
            !binding ||
            !createSessionBinding ||
            binding.actorId !== createSessionBinding.actorId ||
            binding.organizationId !== createSessionBinding.organizationId ||
            binding.sessionId !== createSessionBinding.sessionId ||
            !validateCreatePassword()
        ) {
            throw new Error('session_changed');
        }

        requestId = crypto.randomUUID();

        requestStarted = true;

        const { data, error } =
            await supabase.functions.invoke(
                API,
                {
                    headers: {
                        Authorization: `Bearer ${binding.accessToken}`
                    },
                    body: {
                        action: 'create',
                        request_id: requestId,
                        expected_actor_id: binding.actorId,
                        expected_organization_id: binding.organizationId,
                        expected_session_id: binding.sessionId,
                        full_name: name,
                        email,
                        phone: phone || null,
                        role,
                        temporary_password:
                            $('createPassword').value,
                        confirm_password:
                            $('createConfirmPassword').value
                    }
                }
            );

        if (
            error ||
            data?.success !== true ||
            data.request_id !== requestId ||
            typeof data.user_id !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
                .test(data.user_id) ||
            data.role !== role ||
            data.must_change_password !== true ||
            data.operational_access !== false
        ) {
            throw new Error('unconfirmed');
        }

        const current = await getCreationSessionBinding();

        if (
            closing ||
            !sameSession(current, binding) ||
            !sameSession(current, pageSessionBinding) ||
            !sameSession(current, createSessionBinding)
        ) {
            throw new Error('session_changed_after_request');
        }

        confirmed = true;

    } catch {

        creationAuthorized = false;

        if (requestStarted) {

            createUncertain = true;

            createMessage(
                'Cadastro não confirmado. ' +
                'Não repita a operação. ' +
                'Solicite uma verificação administrativa. Protocolo: ' + requestId
            );

        } else {

            createMessage(
                'Cadastro não autorizado ou indisponível. ' +
                'Nenhuma solicitação de criação foi enviada.'
            );
        }

    } finally {

        $('createPassword').value = '';
        $('createConfirmPassword').value = '';

        $('showCreatePassword').checked = false;
        $('createPassword').type = 'password';
        $('createConfirmPassword').type = 'password';

        createBusy = false;

        if (!closing) {
            lockCreateForm(false);
            validateCreatePassword();
            updateCreateSubmit();
        }
    }

    if (confirmed && !closing) {

        closeCreatePreview();

        await refreshUsers();

        message(
            ready
                ? 'Cadastro confirmado. Troca de senha obrigatória no primeiro acesso.'
                : 'Cadastro confirmado, mas a listagem não pôde ser atualizada.'
        );
    }
}

$('createUserForm').addEventListener(
    'submit',
    submitCreateUser
);

$('createUserForm').addEventListener(
    'input',
    updateCreateSubmit
);

$('createUserForm').addEventListener(
    'change',
    updateCreateSubmit
);

$('createUserDialog').addEventListener(
    'cancel',
    event => {
        if (createBusy) {
            event.preventDefault();
        }
    }
);

// ===== FIM V17.13G.5C.1 =====
// V17.13G.5D.2C - Protecoes de interface.


// ===== V17.13G.6D.2 =====

const EDIT_USER_ENABLED = true;

let editAuthorized = false;
let editBusy = false;
let editOpening = false;
let editUncertain = false;
let editTarget = null;
let editBinding = null;

function editMessage(text) {
    $('editUserMessage').textContent = text;
}

function editAllowed() {
    return EDIT_USER_ENABLED &&
        editAuthorized &&
        location.origin === ORIGIN &&
        profile?.role === 'manager' &&
        ready &&
        !closing &&
        !loading &&
        !editBusy &&
        !createBusy &&
        !editUncertain &&
        Boolean(editTarget && editBinding) &&
        $('editUserDialog').open;
}

function updateEditSubmit() {

    const name = $('editName').value.trim();
    const phone = $('editPhone').value.trim();

    const changed = editTarget && (
        name !== editTarget.full_name ||
        phone !== (editTarget.phone ?? '')
    );

    updateActivation();
    updateReset();
    $('saveEditUser').disabled =
        !editAllowed() ||
        !changed ||
        name.length < 3 ||
        name.length > 150 ||
        phone.length > 30 ||
        !$('editUserForm').checkValidity();
}

function lockEditForm(locked) {

    for (const field of $('editUserForm').elements) {
        field.disabled = locked;
    }

    $('closeEditUser').disabled = locked;
    $('logout').disabled = locked || closing;

    updateActivation(); updateReset();
    if (!locked) updateEditSubmit();
}

async function openEditUser(userId) {

    if (
        closing || loading || !ready ||
        editBusy || editOpening ||
        createBusy || createOpening ||
        $('createUserDialog').open ||
        $('editUserDialog').open
    ) return;

    editOpening = true;

    try {

        const binding = await getCreationSessionBinding();

        if (
            closing || loading || !ready ||
            createBusy || createOpening ||
            $('createUserDialog').open ||
            !sameSession(binding, pageSessionBinding)
        ) return;

        const user = users.find(item => item.id === userId);

        if (
            !user ||
            typeof user.updated_at !== 'string' ||
            !Number.isFinite(Date.parse(user.updated_at))
        ) {
            message('Atualize a listagem antes de editar.', true);
            return;
        }

        editTarget = Object.freeze({
            id: user.id,
            full_name: user.full_name ?? '',
            phone: user.phone ?? null,
            updated_at: user.updated_at,
            active: user.active,
            pending_orders: user.pending_orders,
            linked_plans: user.linked_plans
        });

        editBinding = {
            actorId: binding.actorId,
            organizationId: binding.organizationId,
            sessionId: binding.sessionId
        };

        $('editName').value = editTarget.full_name;
        $('editPhone').value = editTarget.phone ?? '';
        $('editEmail').value = user.email ?? '';
        $('editRole').value = roles[user.role];
        $('editStatus').value = user.active ? 'Ativo' : 'Inativo';

        $('editActivation').textContent =
            user.active ? 'Desativar usuário' : 'Ativar usuário';

        $('editUserDialog').showModal();

        editMessage(
            editUncertain
                ? 'Atualize a listagem antes de uma nova edição.'
                : editAuthorized
                    ? 'Altere o nome ou telefone e salve.'
                    : 'Edição indisponível para esta organização.'
        );

        $('editName').readOnly = !editAuthorized;
        $('editPhone').readOnly = !editAuthorized;

        updateEditSubmit();

    } catch {
        if (!closing) {
            message('Não foi possível abrir o cadastro.', true);
        }
    } finally {
        editOpening = false;
    }
}

function clearEditForm() {
    editTarget = null;
    editBinding = null;
    $('editUserForm').reset();
    $('saveEditUser').disabled = true;
    $('activationReason').value = '';
    $('resetPassword').value = ''; $('resetConfirm').value = '';
    updateActivation(); updateReset();
    editMessage('');
}

function closeEditUser(force = false) {

    if (editBusy && force !== true) return;

    clearEditForm();

    if ($('editUserDialog').open) {
        $('editUserDialog').close();
    }
}

async function submitEditUser(event) {

    event.preventDefault();

    if (!editAllowed()) return;

    if (!$('editUserForm').reportValidity()) return;

    const target = editTarget;
    const expected = editBinding;
    const name = $('editName').value.trim();
    const phone = $('editPhone').value.trim() || null;

    if (
        name.length < 3 ||
        name.length > 150 ||
        (phone && phone.length > 30) ||
        (name === target.full_name && phone === target.phone)
    ) return;

    editBusy = true;
    lockEditForm(true);

    let sent = false;
    let confirmed = false;

    try {

        const health = await request({
            action: 'health'
        }, expected);

        editAuthorized =
            health.capabilities?.update === true;

        const binding = await getCreationSessionBinding();

        if (
            !editAuthorized ||
            closing ||
            !ready ||
            !$('editUserDialog').open ||
            editTarget !== target ||
            !sameSession(binding, expected) ||
            !sameSession(binding, pageSessionBinding) ||
            $('editName').value.trim() !== name ||
            ($('editPhone').value.trim() || null) !== phone
        ) {
            throw new Error('authorization');
        }

        editMessage('Salvando alterações...');

        sent = true;

        const { data, error } =
            await supabase.functions.invoke(API, {
                headers: {
                    Authorization: `Bearer ${binding.accessToken}`
                },
                body: {
                    action: 'update',
                    user_id: target.id,
                    full_name: name,
                    phone,
                    expected_updated_at: target.updated_at,
                    expected_actor_id: binding.actorId,
                    expected_organization_id: binding.organizationId,
                    expected_session_id: binding.sessionId
                }
            });

        const current = await getCreationSessionBinding();

        if (
            closing ||
            !sameSession(current, expected) ||
            !sameSession(current, pageSessionBinding) ||
            error ||
            data?.success !== true ||
            data.user_id !== target.id ||
            data.organization_id !== expected.organizationId ||
            data.full_name !== name ||
            data.phone !== phone ||
            typeof data.changed !== 'boolean' ||
            typeof data.updated_at !== 'string' ||
            !Number.isFinite(Date.parse(data.updated_at))
        ) {
            throw new Error('unconfirmed');
        }

        confirmed = true;

    } catch {

        editAuthorized = false;

        if (sent) editUncertain = true;

        if (!closing) {
            editMessage(
                sent
                    ? 'Alteração não confirmada ou cadastro desatualizado. Não repita sem consultar os dados atuais.'
                    : 'Edição não autorizada. Nenhuma alteração enviada.'
            );
        }

    } finally {

        editBusy = false;

        if (!closing) lockEditForm(false);
    }

    if (confirmed && !closing) {

        closeEditUser();

        await refreshUsers();

        if (!closing) {
            message(
                ready
                    ? 'Alterações confirmadas.'
                    : 'Alterações confirmadas. Atualize a listagem.'
            );
        }
    }
}

$('editUserForm').addEventListener('submit', submitEditUser);
$('editUserForm').addEventListener('input', updateEditSubmit);

$('closeEditUser').addEventListener('click', () => closeEditUser());
$('cancelEditUser').addEventListener('click', () => closeEditUser());

$('editUserDialog').addEventListener('cancel', event => {
    if (editBusy) event.preventDefault();
});

$('editUserDialog').addEventListener('close', () => { if (!$('editUserDialog').open) clearEditForm(); });

// ===== FIM V17.13G.6D.2 =====

// V17.13G.7CD - ativacao controlada
let activationAuthorized = false;
let activationUncertain = false;
function activationAllowed() {
    return activationAuthorized && !activationUncertain && !editUncertain && !closing && !loading && ready &&
        !editBusy && !createBusy && profile?.role === 'manager' && location.origin === ORIGIN &&
        Boolean(editTarget && editBinding && editTarget.id !== profile.id) && $('editUserDialog').open &&
        $('editName').value.trim() === editTarget.full_name && ($('editPhone').value.trim() || null) === editTarget.phone &&
        (!editTarget.active || (Number(editTarget.pending_orders) === 0 && editTarget.pending_orders != null &&
            Number(editTarget.linked_plans) === 0 && editTarget.linked_plans != null && $('activationReason').value.trim().length > 0));
}
function updateActivation() {
    $('editActivation').disabled = !activationAllowed();
    $('activationReason').disabled = editBusy || !activationAuthorized || !editTarget?.active || activationUncertain;
    $('activationInfo').textContent = activationUncertain ? 'Operação não confirmada. Solicite verificação administrativa antes de repetir.' :
        !activationAuthorized ? 'Alteração de situação indisponível.' : editTarget ?
        `OS pendentes: ${editTarget.pending_orders ?? '—'} | Planos vinculados: ${editTarget.linked_plans ?? '—'}. Salve ou descarte alterações cadastrais antes de alterar a situação.` : '';
}
$('activationReason').addEventListener('input', updateActivation);
$('editActivation').addEventListener('click', async () => {
    if (!activationAllowed()) return;
    const target = editTarget, expected = editBinding, active = !target.active;
    const reason = active ? null : $('activationReason').value.trim();
    if (!confirm(active ? 'Confirmar reativação deste usuário?' : 'Confirmar desativação? O acesso será bloqueado.')) return;
    editBusy = true;
    lockEditForm(true);
    updateActivation();
    let sent = false, confirmed = false;
    try {
        const health = await request({action: 'health'}, expected);
        const binding = await getCreationSessionBinding();
        if (health.capabilities?.activation !== true || closing || editTarget !== target ||
            !$('editUserDialog').open || !sameSession(binding, expected) || !sameSession(binding, pageSessionBinding)) throw new Error('authorization');
        sent = true;
        const {data, error} = await supabase.functions.invoke(API, {headers: {Authorization: `Bearer ${binding.accessToken}`}, body: {
            action: active ? 'activate' : 'deactivate', user_id: target.id, reason,
            expected_actor_id: binding.actorId, expected_session_id: binding.sessionId,
            expected_organization_id: binding.organizationId, expected_updated_at: target.updated_at
        }});
        const current = await getCreationSessionBinding();
        if (error || closing || !sameSession(current, expected) || data?.success !== true ||
            data.user_id !== target.id || data.organization_id !== expected.organizationId || data.active !== active ||
            typeof data.changed !== 'boolean' || typeof data.updated_at !== 'string' || !Number.isFinite(Date.parse(data.updated_at))) throw new Error('unconfirmed');
        confirmed = true;
    } catch {
        activationAuthorized = false;
    resetAuthorized = false;
        if (sent) activationUncertain = true;
        if (!closing) editMessage(sent ? 'Operação não confirmada. Não repita antes de verificação administrativa.' : 'Operação indisponível. Nenhuma solicitação enviada.');
    } finally {
        editBusy = false;
        if (!closing) lockEditForm(false);
    }
    if (confirmed && !closing) {
        closeEditUser();
        await refreshUsers();
        if (!closing) message(ready ? 'Situação confirmada.' : 'Situação confirmada; atualize a listagem.');
    }
});

let resetAuthorized = false, resetUncertain = false;
function resetAllowed() {
    const p = $('resetPassword').value;
    return resetAuthorized && !resetUncertain && !activationUncertain && !editUncertain && !closing && !loading && ready && !editBusy && !createBusy && profile?.role === 'manager' && location.origin === ORIGIN && Boolean(editTarget?.active && editBinding && editTarget.id !== profile.id) && $('editUserDialog').open && $('editName').value.trim() === editTarget.full_name && $('editPhone').value.trim() === (editTarget.phone ?? '') && p.length >= 6 && new TextEncoder().encode(p).length <= 72 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p) && p === $('resetConfirm').value;
}
function updateReset() {
    $('resetSubmit').disabled = !resetAllowed();
    $('resetPassword').disabled = $('resetConfirm').disabled = editBusy || !resetAuthorized || resetUncertain || !editTarget?.active || editTarget.id === profile?.id;
}
for (const id of ['resetPassword','resetConfirm']) $(id).addEventListener('input', updateReset);
$('resetSubmit').addEventListener('click', async () => {
    if (!resetAllowed() || !confirm('Redefinir senha e invalidar sessões anteriores?')) return;
    const target = editTarget, expected = editBinding, password = $('resetPassword').value;
    editBusy = true; lockEditForm(true);
    let sent = false, ok = false;
    try {
        const health = await request({action:'health'}, expected);
        if (health.capabilities?.password_reset !== true || closing || editTarget !== target || !$('editUserDialog').open) throw new Error('blocked');
        sent = true;
        const data = await request({action:'password_reset',user_id:target.id,temporary_password:password,confirm_password:password,expected_actor_id:expected.actorId,expected_session_id:expected.sessionId,expected_organization_id:expected.organizationId,expected_updated_at:target.updated_at},expected);
        if (data.user_id !== target.id || data.must_change_password !== true || data.requires_new_login !== true || data.operational_access !== false) throw new Error('unconfirmed');
        ok = true;
    } catch {
        resetAuthorized = false; if (sent) resetUncertain = true;
        if (!closing) editMessage(sent ? 'Redefinição não confirmada. Não repita; consulte a fila e solicite verificação administrativa.' : 'Redefinição indisponível. Nenhuma solicitação enviada.');
    } finally {
        $('resetPassword').value = ''; $('resetConfirm').value = ''; editBusy = false;
        if (!closing) lockEditForm(false);
    }
    if (ok && !closing) { closeEditUser(); await refreshUsers(); if (!closing) message('Senha temporária redefinida. Troca obrigatória no próximo acesso.'); }
});
const auditPages = {history:1,operations:1};
let auditBusy = false;
async function loadAudit(kind, page) {
    if (auditBusy || closing || !ready || editBusy || createBusy || page < 1 || page > 10000) return;
    auditBusy = true;
    const output = $(kind+'Result'); output.textContent = 'Consultando…';
    try {
        const data = await request(kind === 'history' ? {action:'history',page,filter_action:$('historyFilter').value || null} : {action:'password_operations',page});
        const records = kind === 'history' ? data.history : data.operations;
        if (!Array.isArray(records) || !Number.isSafeInteger(data.total) || data.page !== page) throw new Error('invalid');
        auditPages[kind] = page;
        output.textContent = `Página ${page} | Total: ${data.total}\n` + records.map(r => kind === 'history' ? `${r.created_at} | ${r.action} | ${r.target_name ?? '—'} | Gestor: ${r.performed_by_name ?? '—'} | ${r.reason ?? ''}` : `${r.user_name ?? '—'} | ${r.operation_type} | ${r.status} | ${r.requires_attention ? 'Requer atenção' : 'Em acompanhamento'}`).join('\n');
        $(kind+'Prev').disabled = page <= 1; $(kind+'Next').disabled = page * 50 >= data.total;
    } catch { output.textContent = 'Consulta indisponível.'; }
    finally { auditBusy = false; }
}
for (const kind of ['history','operations']) {
    $(kind+'Load').addEventListener('click', () => loadAudit(kind,1));
    $(kind+'Prev').addEventListener('click', () => loadAudit(kind,auditPages[kind]-1));
    $(kind+'Next').addEventListener('click', () => loadAudit(kind,auditPages[kind]+1));
    $(kind+'Prev').disabled = $(kind+'Next').disabled = true;
}
