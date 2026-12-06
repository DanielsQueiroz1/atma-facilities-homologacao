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

    // Cadastro permanece bloqueado.
    $('newUser').disabled = true;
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

async function request(body) {

    const { data, error } =
        await supabase.functions.invoke(
            API,
            { body }
        );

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
            Number(data.page) !== page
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
            button.disabled = true;

            button.title =
                'Operações administrativas em preparação.';

            actions.appendChild(button);
        }
    }

    message(
        `${filtered.length} de ${users.length} usuários exibidos.`
    );
}

async function refreshUsers() {

    if (loading || closing || !profile) return;

    loading = true;

    clearUsers('Carregando usuários...');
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

        const health = await request({
            action: 'health'
        });

        if (health.capabilities?.list !== true) {
            throw new Error('Listagem indisponível.');
        }

        const records = await listAllUsers();

        if (closing) return;

        users = records;
        ready = true;

        indicators();
        renderUsers();

    } catch {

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
        }
    }
}

async function iniciar() {

    controls(false);

    const access = await requireManager();

    if (!access) return;

    profile = access.profile;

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

    if (closing) return;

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

supabase.auth.onAuthStateChange((event) => {

    if (event === 'SIGNED_OUT') {

        closing = true;
        clearUsers('Sessão encerrada.');
        controls(false);

        $('app').hidden = true;

        location.replace('./login.html');
    }
});

iniciar().catch(() => {

    $('app').hidden = true;
    $('loading').hidden = false;

    $('loading').textContent =
        'Não foi possível validar o acesso.';
});