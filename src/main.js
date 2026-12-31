import { createClient } from '@supabase/supabase-js';
import './style.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const root = document.querySelector('#app');
const configured = !!url && !!key && !url.includes('SEU-PROJETO');
const db = configured ? createClient(url, key) : null;
let me = null, profile = null, tab = 'dashboard';
let data = { profiles: [], rooms: [], clients: [], projects: [], tasks: [], bookings: [], project_finance: [], finance_entries: [], project_receipts: [] };
let receiptsReady = false;
let selectedProjectId = '';
let selectedClientId = '';
let financePid = '';
let backTab = 'projects';
let searchClients = '', searchProjects = '', searchTasks = '', taskAssigneeFilter = '';
let agendaView = 'list', weekOffset = 0, financePeriod = 'all', financeKind = 'all', projectKindFilter = 'all';
const STAGES = ['Produção', 'Captação', 'Edição', 'Afinação', 'Mixagem', 'Masterização', 'Entregue'];
const normalizeProjectKind = kind => ['Mixagem', 'Masterização', 'Mixagem e masterização'].includes(kind)
  ? 'Mixagem e masterização' : kind;
const stageOf = p => STAGES.includes(p?.stage) ? p.stage : 'Produção';
const isDoneProject = p => stageOf(p) === 'Entregue' || p?.status === 'Concluído';
const isClosedProject = p => isDoneProject(p) || p?.status === 'Arquivado';
const reservedHours = pid => data.bookings
  .filter(b => String(b.project_id) === String(pid))
  .reduce((s, b) => s + Math.max(0, (new Date(b.ends_at) - new Date(b.starts_at)) / 3600000), 0);
const fmtHours = h => `${Number(h).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}h`;
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const matches = (q, ...parts) => !q || parts.some(x => norm(x).includes(norm(q)));
const phoneDigits = contact => {
  let d = String(contact ?? '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 ? d : '';
};
const waLink = (contact, msg) => {
  const d = phoneDigits(contact);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(msg)}` : '';
};
const dueInfo = (deadline, done) => {
  if (!deadline || done) return { cls: '', label: '' };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(String(deadline).slice(0, 10) + 'T00:00:00');
  const days = Math.round((due - today) / 86400000);
  if (days < 0) return { cls: 'overdue', label: ` · ⚠ atrasado há ${-days} dia(s)` };
  if (days === 0) return { cls: 'due-soon', label: ' · vence hoje' };
  if (days <= 3) return { cls: 'due-soon', label: ` · vence em ${days} dia(s)` };
  return { cls: '', label: '' };
};
const searchBox = (key, value, placeholder) =>
  `<div class="toolbar"><input class="search" type="search" data-search="${key}" value="${esc(value)}" placeholder="${placeholder}"></div>`;
const taskItem = x => {
  const due = dueInfo(x.deadline, x.status === 'Concluída');
  return `<div class="item ${due.cls}"><div><b>${esc(x.title)}</b><span>${esc(project(x.project_id))} · ${esc(name(x.assignee))} · ${esc(x.status)}${x.deadline ? ' · ' + esc(String(x.deadline).slice(0, 10)) : ''}${due.label}</span></div>
  <span class="actions">${admin() || x.assignee === me.id ? `<button class="secondary" data-update-task="${esc(x.id)}">Atualizar</button>` : ''}${admin() ? `<button class="danger" data-delete-task="${esc(x.id)}">Apagar</button>` : ''}</span></div>`;
};

const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cash = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(n) || 0);
const short = d => d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const name = id => data.profiles.find(p => p.id === id)?.display_name || 'Não atribuído';
const project = id => data.projects.find(p => p.id === id)?.name || '—';
const opt = (rows, val = 'id', label = 'name', selected = '') => rows.map(r =>
  `<option value="${esc(r[val])}"${String(r[val]) === String(selected) ? ' selected' : ''}>${esc(r[label])}</option>`).join('');
const optionsFrom = (values, selected = '') => {
  const list = values.includes(selected) || !selected ? values : [selected, ...values];
  return list.map(v => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(v)}</option>`).join('');
};
const admin = () => profile?.role === 'admin';
const canEdit = row => admin() || (!!row?.created_by && row.created_by === me?.id);
const valid = e => { if (e) alert(e.message || String(e)); return !e; };
// Valor para <input type="datetime-local"> no horário local do aparelho.
const localInput = d => {
  if (!d) return '';
  const date = new Date(d);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const logoImg = cls => `<img class="${cls}" src="/logo.svg" alt="DR5 Estúdio">`;
const head = t => `<header><div class="brand">${logoImg('logo-header')}<div><b>DR5 <span>Manager</span></b><small>${esc(t)}</small></div></div><div class="right">${esc(profile?.display_name || '')} <button class="secondary" id="logout">Sair</button></div></header>`;

function loginPage() {
  root.innerHTML = `<main class="auth card">${logoImg('logo-auth')}<h1>DR5 Manager</h1><p>Entre com a conta criada pelo administrador do estúdio.</p>
    <form id="loginForm"><label>E-mail<input name="email" type="email" autocomplete="username" required></label>
    <label>Senha<input name="password" type="password" autocomplete="current-password" required></label>
    <button>Entrar</button> <button class="secondary" type="button" id="forgot">Esqueci minha senha</button><div id="msg"></div></form></main>`;
  document.querySelector('#loginForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const { error } = await db.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) {
      const m = (error.message || '').toLowerCase();
      document.querySelector('#msg').textContent =
        m.includes('invalid login credentials') ? 'E-mail ou senha incorretos. Se a senha foi preenchida automaticamente, apague e digite de novo, ou use "Esqueci minha senha".'
        : m.includes('email not confirmed') ? 'Seu e-mail ainda não foi confirmado. Procure o e-mail de confirmação na sua caixa de entrada.'
        : m.includes('rate limit') || m.includes('too many') ? 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
        : `Não foi possível entrar agora. Confira sua internet e tente de novo. (${error.message || 'erro desconhecido'})`;
    }
    else await start();
  };
  document.querySelector('#forgot').onclick = async () => {
    const email = document.querySelector('input[name="email"]').value.trim();
    const msg = document.querySelector('#msg');
    if (!email) { msg.textContent = 'Digite seu e-mail acima e toque em "Esqueci minha senha" de novo.'; return; }
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    if (!error) {
      msg.textContent = 'Se esse e-mail tiver conta no DR5 Manager, você vai receber um link para criar uma nova senha.';
    } else {
      const m = (error.message || '').toLowerCase();
      msg.textContent =
        m.includes('rate limit') || m.includes('too many') || m.includes('only request this after')
          ? 'Muitos pedidos de recuperação seguidos. Espere alguns minutos e tente de novo uma vez só.'
          : m.includes('redirect')
            ? 'O endereço de retorno da recuperação ainda não foi liberado no Supabase. Avise o administrador.'
            : `Não foi possível enviar o e-mail de recuperação. (${error.message || 'erro desconhecido'})`;
    }
  };
}

function recoveryPage() {
  root.innerHTML = `<main class="auth card">${logoImg('logo-auth')}<h1>Nova senha</h1><p>Digite a nova senha da sua conta.</p>
    <form id="recoveryForm"><label>Nova senha<input name="password" type="password" autocomplete="new-password" required></label>
    <button>Salvar nova senha</button><div id="msg"></div></form></main>`;
  document.querySelector('#recoveryForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const { error } = await db.auth.updateUser({ password: f.get('password') });
    if (error) { document.querySelector('#msg').textContent = 'Não foi possível salvar a nova senha. Peça um novo link e tente de novo.'; return; }
    history.replaceState(null, '', window.location.pathname);
    await start();
  };
}

async function load() {
  const names = ['profiles', 'rooms', 'clients', 'projects', 'tasks', 'bookings'];
  if (admin()) names.push('project_finance', 'finance_entries');
  else { data.project_finance = []; data.finance_entries = []; }
  const res = await withTimeout(Promise.all(names.map(n => db.from(n).select('*'))));
  const err = res.find(r => r.error);
  if (err) { valid(err.error); return false; }
  names.forEach((n, i) => data[n] = res[i].data || []);
  if (admin()) {
    const r = await db.from('project_receipts').select('*');
    receiptsReady = !r.error;
    data.project_receipts = r.error ? [] : (r.data || []);
  } else { receiptsReady = false; data.project_receipts = []; }
  return true;
}

function dashboard() {
  const ongoing = data.projects.filter(p => !isClosedProject(p)).length;
  const pending = data.tasks.filter(t => t.status !== 'Concluída').length;
  const b = data.bookings.filter(x => x.starts_at >= new Date().toISOString()).length;
  const startOfDay = offset => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
  const dayBookings = offset => data.bookings
    .filter(x => new Date(x.starts_at) >= startOfDay(offset) && new Date(x.starts_at) < startOfDay(offset + 1))
    .sort((a, b2) => a.starts_at.localeCompare(b2.starts_at));
  const today = dayBookings(0), tomorrow = dayBookings(1);
  const dueTasks = data.tasks
    .filter(x => x.status !== 'Concluída' && x.deadline && new Date(String(x.deadline).slice(0, 10) + 'T00:00:00') <= startOfDay(3))
    .sort((a, b2) => String(a.deadline).localeCompare(String(b2.deadline)));
  const dueProjects = data.projects
    .filter(p => !isClosedProject(p) && p.deadline
      && new Date(String(p.deadline).slice(0, 10) + 'T00:00:00') <= startOfDay(7))
    .sort((a, b2) => String(a.deadline).localeCompare(String(b2.deadline)));
  let receivable = '';
  if (admin()) {
    const totalContract = data.project_finance.reduce((s, f) => s + Number(f.contract_amount || 0), 0);
    const totalReceived = data.project_receipts.filter(r => r.received).reduce((s, r) => s + Number(r.amount), 0);
    receivable = `<div class="card"><h2>A receber</h2><p><b>${cash(totalContract - totalReceived)}</b> restantes de ${cash(totalContract)} contratados · ${cash(totalReceived)} já recebidos.</p></div>`;
  }
  const sessionList = list => list.map(bookingItem).join('') || '<p>Nenhuma sessão.</p>';
  return `<div class="toolbar">
      <button data-form="project">+ Novo projeto</button>
      ${admin() ? '<button data-form="task">+ Nova tarefa</button>' : ''}
      <button data-form="booking">+ Nova reserva</button>
      <button data-form="client">+ Novo cliente</button>
    </div>
    <div class="stats">
    <button type="button" class="card stat-card" data-tab="ongoing"><b>${ongoing}</b><span>Projetos abertos</span><small>Toque para abrir ›</small></button>
    <button type="button" class="card stat-card" data-tab="tasks"><b>${pending}</b><span>Tarefas pendentes</span><small>Toque para abrir ›</small></button>
    <button type="button" class="card stat-card" data-tab="bookings"><b>${b}</b><span>Reservas futuras</span><small>Toque para abrir ›</small></button>
    <button type="button" class="card stat-card" data-tab="rooms"><b>${data.rooms.length}</b><span>Salas cadastradas</span><small>Toque para abrir ›</small></button></div>
    <div class="card"><h2>Hoje no estúdio</h2>${sessionList(today)}</div>
    <div class="card"><h2>Amanhã</h2>${sessionList(tomorrow)}</div>
    <div class="card"><h2>Tarefas vencendo</h2>${dueTasks.map(taskItem).join('') || '<p>Nenhuma tarefa vencendo nos próximos dias.</p>'}</div>
    <div class="card"><h2>Projetos com prazo perto</h2>${dueProjects.map(projectItem).join('') || '<p>Nenhum projeto com prazo nos próximos 7 dias.</p>'}</div>
    ${receivable}
    <div class="card"><h2>Projetos recentes</h2>${data.projects.slice().reverse().slice(0, 10).map(p =>
      `<div class="item"><button type="button" class="linklike" data-open-project="${esc(p.id)}"><b>${esc(p.name)}</b></button><span>${esc(p.kind)}${p.detail ? ' — ' + esc(p.detail) : ''} · ${esc(p.tracks)} faixa(s) · ${esc(p.status)} · ${esc(stageOf(p))}</span></div>`).join('') || 'Ainda não há projetos.'}</div>`;
}

function clients() {
  const list = data.clients.filter(c => matches(searchClients, c.name, c.contact));
  return `<div class="toolbar"><button data-form="client">+ Novo cliente</button></div>
    ${searchBox('clients', searchClients, 'Buscar cliente pelo nome ou contato...')}
    <div class="card"><h2>Clientes</h2>${list.map(c => {
      const wa = waLink(c.contact, `Olá, ${c.name}! Aqui é do DR5 Estúdio.`);
      const count = data.projects.filter(p => String(p.client_id) === String(c.id)).length;
      return `<div class="item"><div><button type="button" class="linklike" data-open-client="${esc(c.id)}"><b>${esc(c.name)}</b></button>
      <span>${esc(c.contact)} · ${count} projeto(s) · cadastrado por ${esc(name(c.created_by))}</span></div>
      <span class="actions"><button class="secondary" data-open-client="${esc(c.id)}">Ver projetos</button>
      ${wa ? `<a class="buttonlike secondary" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      ${canEdit(c) ? `<button class="secondary" data-edit-client="${esc(c.id)}">Editar</button><button class="danger" data-delete-client="${esc(c.id)}">Apagar</button>` : ''}</span></div>`;
    }).join('') || 'Nenhum cliente encontrado.'}</div>`;
}

function clientDetail() {
  const c = data.clients.find(x => String(x.id) === String(selectedClientId));
  if (!c) return '<div class="card"><h2>Cliente não encontrado</h2><button class="secondary" data-back-clients="1">‹ Voltar</button></div>';
  const projects = data.projects.filter(p => String(p.client_id) === String(c.id));
  const ongoing = projects.filter(p => !isClosedProject(p));
  const done = projects.filter(isDoneProject);
  const wa = waLink(c.contact, `Olá, ${c.name}! Aqui é do DR5 Estúdio.`);
  let financeSummary = '';
  if (admin()) {
    const ids = projects.map(p => p.id);
    const contract = data.project_finance.filter(f => ids.includes(f.project_id))
      .reduce((s, f) => s + Number(f.contract_amount || 0), 0);
    const received = data.project_receipts.filter(r => ids.includes(r.project_id) && r.received)
      .reduce((s, r) => s + Number(r.amount), 0);
    financeSummary = `<div class="stats">
      <div class="card"><b>${cash(contract)}</b><span>Total contratado</span></div>
      <div class="card"><b>${cash(received)}</b><span>Já recebido</span></div>
      <div class="card"><b>${cash(contract - received)}</b><span>Restante a receber</span></div>
    </div>`;
  }
  return `<div class="toolbar"><button class="secondary" data-back-clients="1">‹ Voltar aos clientes</button>
      <button data-form="project" data-client="${esc(c.id)}">+ Novo projeto deste cliente</button>
      ${canEdit(c) ? `<button class="secondary" data-edit-client="${esc(c.id)}">Editar cliente</button>` : ''}</div>
    <div class="card"><h2>${esc(c.name)}</h2>
      <p><b>Contato:</b> ${esc(c.contact || '—')}
      ${wa ? ` <a class="buttonlike secondary" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</p>
      <p><b>Projetos:</b> ${projects.length} no total · ${ongoing.length} em andamento · ${done.length} concluído(s)</p>
      ${financeSummary}</div>
    <div class="card"><h2>Projetos de ${esc(c.name)}</h2>
      ${projects.map(projectItem).join('') || 'Este cliente ainda não tem projetos.'}</div>`;
}

const projectItem = p =>
  `<div class="item ${dueInfo(p.deadline, isClosedProject(p)).cls}"><div><button type="button" class="linklike" data-open-project="${esc(p.id)}"><b>${esc(p.name)}</b></button><span>${esc(data.clients.find(c => c.id === p.client_id)?.name || '')} · ${esc(p.kind)}${p.detail ? ' — ' + esc(p.detail) : ''} · ${esc(p.tracks)} faixa(s) · ${esc(p.status)} · <b class="stage">${esc(stageOf(p))}</b>${p.deadline ? ' · Prazo: ' + esc(String(p.deadline).slice(0, 10)) : ''}${dueInfo(p.deadline, isClosedProject(p)).label}${reservedHours(p.id) || p.studio_hours ? ` · Estúdio: ${fmtHours(reservedHours(p.id))} reservadas${p.studio_hours ? ' de ' + fmtHours(p.studio_hours) + ' contratadas' : ''}` : ''}</span></div>
  <span class="actions"><button class="secondary" data-open-project="${esc(p.id)}">Abrir</button>${admin() ? `<button class="secondary" data-open-finance="${esc(p.id)}">Financeiro</button>` : ''}${canEdit(p) ? `<button class="secondary" data-edit-project="${esc(p.id)}">Editar</button>` : ''}${admin() ? `<button class="danger" data-delete-project="${esc(p.id)}">Apagar</button>` : ''}</span></div>`;

const projectKindFilterUi = () => {
  const kinds = [...new Set([...PROJECT_KINDS,
    ...data.projects.map(p => normalizeProjectKind(String(p.kind || '').trim())).filter(Boolean),
    ...(data.projects.some(p => !String(p.kind || '').trim()) ? ['Sem modalidade'] : [])])];
  const selectedKind = kinds.includes(projectKindFilter) ? projectKindFilter : 'all';
  return { kinds, selectedKind };
};
const matchesProjectFilters = (p, selectedKind) => matches(searchProjects, p.name,
  data.clients.find(c => c.id === p.client_id)?.name, p.status, stageOf(p), p.detail,
  normalizeProjectKind(String(p.kind || '').trim()))
  && (selectedKind === 'all'
    || (normalizeProjectKind(String(p.kind || '').trim()) || 'Sem modalidade') === selectedKind);
const projectKindSelect = ({ kinds, selectedKind }) => `<label>Tipo de serviço
      <select data-project-kind="1">
        <option value="all"${selectedKind === 'all' ? ' selected' : ''}>Todos os serviços</option>
        ${kinds.map(kind => `<option value="${esc(kind)}"${selectedKind === kind ? ' selected' : ''}>${esc(kind)}</option>`).join('')}
      </select></label>`;

function projects() {
  const filter = projectKindFilterUi();
  const list = data.projects.filter(p => matchesProjectFilters(p, filter.selectedKind));
  return `<div class="toolbar"><button data-form="project">+ Novo projeto</button>
      ${projectKindSelect(filter)}</div>
    ${searchBox('projects', searchProjects, 'Buscar projeto, cliente, status ou etapa...')}
    <div class="card"><h2>Projetos (${list.length})</h2>${list.map(projectItem).join('') || 'Nenhum projeto encontrado neste filtro.'}</div>`;
}

function delivered() {
  const filter = projectKindFilterUi();
  const list = data.projects.slice().reverse()
    .filter(p => isDoneProject(p) && p.status !== 'Arquivado'
      && matchesProjectFilters(p, filter.selectedKind));
  return `<div class="toolbar">${projectKindSelect(filter)}</div>
    ${searchBox('projects', searchProjects, 'Buscar projeto entregue, cliente ou serviço...')}
    <div class="card"><h2>Entregues (${list.length})</h2>
    <p>Trabalhos com etapa Entregue ou status Concluído.</p>
    ${list.map(projectItem).join('') || 'Nenhum projeto entregue neste filtro.'}</div>`;
}

function ongoing() {
  const list = data.projects.filter(p => !isClosedProject(p)
    && matches(searchProjects, p.name, data.clients.find(c => c.id === p.client_id)?.name, p.status, stageOf(p), p.detail));
  const groups = STAGES.map(stage => {
    const inStage = list.filter(p => stageOf(p) === stage);
    return inStage.length ? `<div class="card"><h2>${esc(stage)} (${inStage.length})</h2>${inStage.map(projectItem).join('')}</div>` : '';
  }).join('');
  return `${searchBox('projects', searchProjects, 'Buscar projeto, cliente ou etapa...')}
    <div class="card"><h2>Projetos em andamento (${list.length})</h2><p>Organizados por etapa de produção. Abra um projeto para avançar a etapa.</p></div>
    ${groups || '<div class="card">Nenhum projeto em andamento.</div>'}`;
}

function projectDetail() {
  const p = data.projects.find(x => String(x.id) === String(selectedProjectId));
  if (!p) return '<div class="card"><h2>Projeto não encontrado</h2><button class="secondary" data-back="1">‹ Voltar</button></div>';
  const client = data.clients.find(c => c.id === p.client_id);
  const tasks = data.tasks.filter(x => String(x.project_id) === String(p.id));
  const bookings = data.bookings.filter(x => String(x.project_id) === String(p.id))
    .slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const done = tasks.filter(x => x.status === 'Concluída').length;
  let financeSummary = '';
  if (admin()) {
    const f = data.project_finance.find(x => x.project_id === p.id);
    const contract = Number(f?.contract_amount || 0);
    const received = data.project_receipts.filter(x => x.project_id === p.id && x.received)
      .reduce((s, r) => s + Number(r.amount), 0);
    const costs = data.finance_entries.filter(x => x.project_id === p.id)
      .reduce((s, r) => s + Number(r.amount), 0);
    financeSummary = `<div class="card"><h2>Financeiro</h2>
      <div class="stats">
        <div class="card"><b>${cash(contract)}</b><span>Valor contratado</span></div>
        <div class="card"><b>${cash(received)}</b><span>Já recebido</span></div>
        <div class="card"><b>${cash(contract - received)}</b><span>Restante a receber</span></div>
        <div class="card"><b>${cash(contract - costs)}</b><span>Margem estimada</span></div>
      </div>
      <div class="toolbar"><button data-open-finance="${esc(p.id)}">Abrir financeiro completo</button>
      ${contract - received > 0 && waLink(client?.contact, `Olá, ${client?.name || ''}! Aqui é do DR5 Estúdio. Sobre o projeto ${p.name}, resta ${cash(contract - received)} a receber. Qualquer dúvida me chama por aqui.`)
        ? `<a class="buttonlike secondary" href="${esc(waLink(client?.contact, `Olá, ${client?.name || ''}! Aqui é do DR5 Estúdio. Sobre o projeto ${p.name}, resta ${cash(contract - received)} a receber. Qualquer dúvida me chama por aqui.`))}" target="_blank" rel="noopener">Cobrar restante no WhatsApp</a>` : ''}
      </div></div>`;
  }
  return `<div class="toolbar"><button class="secondary" data-back="1">‹ Voltar</button>
      ${canEdit(p) ? `<button class="secondary" data-edit-project="${esc(p.id)}">Editar projeto</button>` : ''}
      ${admin() ? `<button class="danger" data-delete-project="${esc(p.id)}">Apagar</button>` : ''}</div>
    <div class="card"><h2>${esc(p.name)}</h2>
      <p><b>Cliente:</b> ${esc(client?.name || '—')}${client?.contact ? ` · ${esc(client.contact)}` : ''}
        ${waLink(client?.contact, `Olá, ${client?.name || ''}! Aqui é do DR5 Estúdio, sobre o projeto ${p.name}.`)
          ? ` <a class="buttonlike secondary" href="${esc(waLink(client?.contact, `Olá, ${client?.name || ''}! Aqui é do DR5 Estúdio, sobre o projeto ${p.name}.`))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</p>
      <p><b>Status:</b> ${esc(p.status)} · <b>Modalidade:</b> ${esc(p.kind)}${p.detail ? ' — ' + esc(p.detail) : ''} · <b>Faixas:</b> ${esc(p.tracks)}${p.deadline ? ` · <b>Prazo:</b> ${esc(String(p.deadline).slice(0, 10))}` : ''}${dueInfo(p.deadline, isClosedProject(p)).label}</p>
      <p><b>Tarefas:</b> ${done} de ${tasks.length} concluída(s)</p>
      <div class="toolbar"><label>Etapa de produção
        <select data-stage-select="${esc(p.id)}">${STAGES.map(s => `<option value="${esc(s)}"${s === stageOf(p) ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
        ${STAGES.indexOf(stageOf(p)) < STAGES.length - 1
          ? `<button data-advance-stage="${esc(p.id)}">Avançar para ${esc(STAGES[STAGES.indexOf(stageOf(p)) + 1])} ›</button>` : '<b>Projeto entregue ✓</b>'}
      </div>
      <div class="stage-track">${STAGES.map(s => `<span class="${STAGES.indexOf(s) <= STAGES.indexOf(stageOf(p)) ? 'on' : ''}">${esc(s)}</span>`).join('')}</div>
    </div>
    <div class="card"><h2>Horas de estúdio</h2>
      <div class="stats">
        <div class="card"><b>${fmtHours(reservedHours(p.id))}</b><span>Horas reservadas</span></div>
        ${p.studio_hours ? `<div class="card"><b>${fmtHours(p.studio_hours)}</b><span>Horas contratadas</span></div>
        <div class="card"><b>${fmtHours(Math.max(0, Number(p.studio_hours) - reservedHours(p.id)))}</b><span>Horas restantes</span></div>` : ''}
        <div class="card"><b>${bookings.length}</b><span>Sessões reservadas</span></div>
      </div>
      <div class="toolbar"><button data-form="booking" data-project="${esc(p.id)}">+ Reservar horas neste projeto</button></div>
    </div>
    <div class="card"><h2>Links do projeto</h2>
      ${String(p.links || '').split('\n').filter(Boolean).map(line => {
        const [label, url] = line.includes('|') ? line.split('|').map(x => x.trim()) : [line.trim(), line.trim()];
        const href = /^https?:\/\//i.test(url) ? url : 'https://' + url;
        return `<div class="item"><a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a></div>`;
      }).join('') || '<p>Nenhum link salvo. Cole abaixo os links do Drive, WeTransfer, mixagens...</p>'}
      <label>Um link por linha. Se quiser, escreva: nome | endereço
        <textarea id="projectLinks" rows="4" placeholder="Stems | https://...&#10;Mix v1 | https://...">${esc(p.links || '')}</textarea></label>
      <div class="toolbar"><button data-save-links="${esc(p.id)}">Salvar links</button></div>
    </div>
    <div class="card"><h2>Tarefas do projeto</h2>
      ${admin() ? `<div class="toolbar"><button data-form="task" data-project="${esc(p.id)}">+ Nova tarefa neste projeto</button></div>` : ''}
      ${tasks.map(taskItem).join('') || 'Nenhuma tarefa neste projeto.'}</div>
    <div class="card"><h2>Sessões e reservas</h2>
      <div class="toolbar"><button data-form="booking" data-project="${esc(p.id)}">+ Nova reserva neste projeto</button></div>
      ${bookings.map(bookingItem).join('') || 'Nenhuma reserva neste projeto.'}</div>
    ${financeSummary}`;
}

function tasks() {
  const list = data.tasks.filter(x =>
    (!taskAssigneeFilter || String(x.assignee) === String(taskAssigneeFilter))
    && matches(searchTasks, x.title, project(x.project_id), name(x.assignee), x.status));
  return `${admin() ? '<div class="toolbar"><button data-form="task">+ Distribuir tarefa</button></div>' : ''}
    ${searchBox('tasks', searchTasks, 'Buscar tarefa, projeto ou pessoa...')}
    <div class="toolbar"><label>Responsável
      <select data-task-assignee="1"><option value="">Todos</option>
      ${data.profiles.map(pr => `<option value="${esc(pr.id)}"${String(pr.id) === String(taskAssigneeFilter) ? ' selected' : ''}>${esc(pr.display_name)}</option>`).join('')}
      </select></label></div>
    <div class="card"><h2>Tarefas — todos visualizam</h2>${list.map(taskItem).join('') || 'Nenhuma tarefa encontrada.'}</div>`;
}

const gcalDate = d => new Date(d).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
const bookingTitle = b => `${data.rooms.find(r => r.id === b.room_id)?.name || 'Sala'} · ${b.service}`;
const googleCalendarLink = b => {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `DR5 · ${bookingTitle(b)}`,
    dates: `${gcalDate(b.starts_at)}/${gcalDate(b.ends_at)}`,
    details: `Projeto: ${project(b.project_id)}\nProfissional: ${name(b.professional_id)}\nReserva do DR5 Manager`,
    location: `DR5 Estúdio · ${data.rooms.find(r => r.id === b.room_id)?.name || ''}`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
};
const bookingItem = b =>
  `<div class="item"><div><b>${esc(bookingTitle(b))}</b>
  <span>${short(b.starts_at)} até ${short(b.ends_at)} · ${esc(name(b.professional_id))} · ${esc(project(b.project_id))}${b.client_id ? ' · Cliente: ' + esc(data.clients.find(c => String(c.id) === String(b.client_id))?.name || '') : ''}${Number(b.amount) > 0 ? ` · ${cash(b.amount)} · ${b.paid ? 'pago ✓' : 'a receber'}` : ''}</span></div>
  <span class="actions"><a class="buttonlike secondary" href="${esc(googleCalendarLink(b))}" target="_blank" rel="noopener">Google Agenda</a>
  ${(() => { const c = data.clients.find(x => String(x.id) === String(b.client_id)) || data.clients.find(x => x.id === data.projects.find(p => p.id === b.project_id)?.client_id);
    const wa = waLink(c?.contact, `Olá, ${c?.name || ''}! Aqui é do DR5 Estúdio, confirmando nossa sessão ${short(b.starts_at)}: ${b.service}. Te esperamos!`);
    return wa ? `<a class="buttonlike secondary" href="${esc(wa)}" target="_blank" rel="noopener">Lembrar no WhatsApp</a>` : ''; })()}
  ${admin() && Number(b.amount) > 0 ? `<button class="secondary" data-toggle-booking-paid="${esc(b.id)}">${b.paid ? 'Pago ✓' : 'Marcar pago'}</button>` : ''}
  ${canEdit(b) ? `<button class="secondary" data-edit-booking="${esc(b.id)}">Editar</button><button class="danger" data-cancel="${esc(b.id)}">Cancelar</button>` : ''}</span></div>`;

function downloadIcs() {
  const escIcs = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const events = data.bookings
    .filter(b => b.ends_at >= new Date().toISOString())
    .map(b => ['BEGIN:VEVENT', `UID:${b.id}@dr5-manager`, `DTSTAMP:${gcalDate(new Date())}`,
      `DTSTART:${gcalDate(b.starts_at)}`, `DTEND:${gcalDate(b.ends_at)}`,
      `SUMMARY:${escIcs('DR5 · ' + bookingTitle(b))}`,
      `DESCRIPTION:${escIcs(`Projeto: ${project(b.project_id)} · Profissional: ${name(b.professional_id)}`)}`,
      `LOCATION:${escIcs('DR5 Estúdio · ' + (data.rooms.find(r => r.id === b.room_id)?.name || ''))}`,
      'END:VEVENT'].join('\r\n'));
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DR5 Manager//Agenda//PT-BR', ...events, 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'dr5-agenda.ics';
  a.click();
  URL.revokeObjectURL(a.href);
}

function bookings() {
  const toolbar = `<div class="toolbar"><button data-form="booking">+ Nova reserva</button>
    <button class="secondary" data-agenda-view="list">Lista</button>
    <button class="secondary" data-agenda-view="week">Semana</button>
    <button class="secondary" data-download-ics="1">Baixar agenda (.ics)</button></div>`;
  if (agendaView === 'week') {
    const monday = new Date(); monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + weekOffset * 7);
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = new Date(monday); day.setDate(day.getDate() + i);
      const next = new Date(day); next.setDate(next.getDate() + 1);
      const list = data.bookings
        .filter(b => new Date(b.starts_at) >= day && new Date(b.starts_at) < next)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      const label = day.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
      const isToday = day.toDateString() === new Date().toDateString();
      return `<div class="card ${isToday ? 'today' : ''}"><h2>${esc(label)}${isToday ? ' · hoje' : ''}</h2>${list.map(bookingItem).join('') || '<p>Livre.</p>'}</div>`;
    }).join('');
    return `${toolbar}
      <div class="toolbar"><button class="secondary" data-week="-1">‹ Semana anterior</button>
      <button class="secondary" data-week="0">Esta semana</button>
      <button class="secondary" data-week="1">Próxima semana ›</button></div>
      ${days}`;
  }
  return `${toolbar}
    <div class="card"><h2>Agenda compartilhada</h2><p>Toque em <b>Google Agenda</b> numa reserva para adicioná-la à sua agenda do Google, ou baixe o arquivo .ics com todas as reservas futuras e importe no Google Agenda.</p>
    ${data.bookings.slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map(bookingItem).join('') || 'Sem reservas.'}</div>`;
}

function rentals() {
  const list = data.bookings.slice().sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const withValue = list.filter(b => Number(b.amount) > 0);
  const received = withValue.filter(b => b.paid).reduce((s, b) => s + Number(b.amount), 0);
  const pending = withValue.filter(b => !b.paid).reduce((s, b) => s + Number(b.amount), 0);
  const hours = list.reduce((s, b) => s + Math.max(0, (new Date(b.ends_at) - new Date(b.starts_at)) / 3600000), 0);
  return `<div class="toolbar"><button data-form="booking" data-service="Ensaio / locação">+ Novo ensaio / locação</button></div>
    <div class="stats">
      <div class="card"><b>${fmtHours(hours)}</b><span>Horas reservadas no total</span></div>
      ${admin() ? `<div class="card"><b>${cash(received)}</b><span>Recebido de ensaios/locações</span></div>
      <div class="card"><b>${cash(pending)}</b><span>A receber</span></div>` : ''}
    </div>
    <div class="card"><h2>Ensaios e locações</h2>
    <p>Cliente que só quer horas de estúdio não precisa virar projeto: cadastre aqui com cliente, duração e valor. O valor entra no relatório do Financeiro.</p>
    ${list.map(bookingItem).join('') || 'Nenhum ensaio ou locação cadastrado.'}</div>`;
}

function rooms() {
  return `<div class="cards">${data.rooms.map(r => {
    const sala03 = /\b0?3\b/.test(String(r.name || ''));
    return `<section class="card"><h2>${esc(r.name)}</h2><p>${esc(r.kind)}</p>
      ${r.priority ? `<p><b>Prioridade:</b> ${esc(r.priority)}</p>` : ''}
      <p>${sala03
        ? 'A Sala 03 tem prioridade de mixagem/masterização e pode captar voz, guitarra e baixo.'
        : 'Disponível para as seis categorias de serviço, conforme a agenda compartilhada.'}</p></section>`;
  }).join('')}</div>`;
}

function financeReport() {
  const monthOf = x => x?.created_at ? String(x.created_at).slice(0, 7) : '';
  const months = [...new Set([...data.project_receipts, ...data.finance_entries].map(monthOf)
    .concat(data.bookings.filter(b => Number(b.amount) > 0).map(b => String(b.starts_at).slice(0, 7)))
    .filter(Boolean))]
    .sort().reverse();
  const monthLabel = m => {
    const [y, mo] = m.split('-');
    return new Date(Number(y), Number(mo) - 1, 1)
      .toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  };
  const inPeriod = x => financePeriod === 'all' || monthOf(x) === financePeriod;
  const RENTALS_KIND = 'Ensaios / locações';
  const projectById = id => data.projects.find(p => String(p.id) === String(id));
  const normalizeKind = normalizeProjectKind;
  const kindOfProject = pid => normalizeKind(String(projectById(pid)?.kind || '').trim()) || 'Sem modalidade';
  const kindOfBooking = b => b.project_id ? kindOfProject(b.project_id) : RENTALS_KIND;
  const hasNoKind = data.projects.some(p => !String(p.kind || '').trim())
    || [...data.project_receipts, ...data.finance_entries].some(x => !projectById(x.project_id));
  const kinds = [...new Set([...PROJECT_KINDS,
    ...data.projects.map(p => normalizeKind(String(p.kind || '').trim())).filter(Boolean),
    RENTALS_KIND,
    ...(hasNoKind ? ['Sem modalidade'] : [])])];
  const selectedKind = kinds.includes(financeKind) ? financeKind : 'all';
  const inKind = kind => selectedKind === 'all' || kind === selectedKind;

  const periodReceipts = data.project_receipts.filter(inPeriod);
  const periodEntries = data.finance_entries.filter(inPeriod);
  const periodRentals = data.bookings.filter(b => Number(b.amount) > 0
    && (financePeriod === 'all' || String(b.starts_at).slice(0, 7) === financePeriod));
  const receipts = periodReceipts.filter(r => inKind(kindOfProject(r.project_id)));
  const entries = periodEntries.filter(e => inKind(kindOfProject(e.project_id)));
  const rentalsInPeriod = periodRentals.filter(b => inKind(kindOfBooking(b)));
  const rentalsReceived = rentalsInPeriod.filter(b => b.paid).reduce((s, b) => s + Number(b.amount), 0);
  const rentalsPending = rentalsInPeriod.filter(b => !b.paid).reduce((s, b) => s + Number(b.amount), 0);
  const received = receipts.filter(r => r.received).reduce((s, r) => s + Number(r.amount), 0) + rentalsReceived;
  const pendingReceipts = receipts.filter(r => !r.received).reduce((s, r) => s + Number(r.amount), 0) + rentalsPending;
  const costs = entries.reduce((s, r) => s + Number(r.amount), 0);
  const costsPaid = entries.filter(e => e.paid).reduce((s, r) => s + Number(r.amount), 0);
  const standaloneRentals = data.bookings.filter(b => Number(b.amount) > 0 && !b.project_id);
  const contract = selectedKind === RENTALS_KIND
    ? standaloneRentals.reduce((s, b) => s + Number(b.amount), 0)
    : data.project_finance
      .filter(f => inKind(kindOfProject(f.project_id)))
      .reduce((s, f) => s + Number(f.contract_amount || 0), 0);
  const allReceived = selectedKind === RENTALS_KIND
    ? standaloneRentals.filter(b => b.paid).reduce((s, b) => s + Number(b.amount), 0)
    : data.project_receipts
      .filter(r => r.received && inKind(kindOfProject(r.project_id)))
      .reduce((s, r) => s + Number(r.amount), 0);

  const byKind = {};
  const kindRow = kind => byKind[kind] = byKind[kind]
    || { received: 0, costsPaid: 0, toReceive: 0, toPay: 0 };
  for (const r of periodReceipts) {
    const row = kindRow(kindOfProject(r.project_id));
    if (r.received) row.received += Number(r.amount);
    else row.toReceive += Number(r.amount);
  }
  for (const b of periodRentals) {
    const row = kindRow(kindOfBooking(b));
    if (b.paid) row.received += Number(b.amount);
    else row.toReceive += Number(b.amount);
  }
  for (const e of periodEntries) {
    const row = kindRow(kindOfProject(e.project_id));
    if (e.paid) row.costsPaid += Number(e.amount);
    else row.toPay += Number(e.amount);
  }
  if (financePeriod === 'all') {
    // No geral, o "a receber" de cada tipo é o restante do contratado
    // (os recebimentos pendentes lançados já fazem parte desse restante).
    const contractByKind = {}, receivedByKind = {};
    for (const f of data.project_finance) {
      const kind = kindOfProject(f.project_id);
      contractByKind[kind] = (contractByKind[kind] || 0) + Number(f.contract_amount || 0);
    }
    for (const r of data.project_receipts.filter(x => x.received)) {
      const kind = kindOfProject(r.project_id);
      receivedByKind[kind] = (receivedByKind[kind] || 0) + Number(r.amount);
    }
    for (const [kind, total] of Object.entries(contractByKind)) {
      const row = kindRow(kind);
      row.toReceive = Math.max(row.toReceive, total - (receivedByKind[kind] || 0), 0);
    }
  }
  const kindRows = Object.entries(byKind)
    .filter(([, v]) => v.received || v.costsPaid || v.toReceive || v.toPay)
    .sort((a, b) => (b[1].received - b[1].costsPaid) - (a[1].received - a[1].costsPaid)
      || b[1].received - a[1].received);

  const byPerson = {};
  for (const e of entries) {
    const who = (e.person || e.label || 'Sem nome').trim() || 'Sem nome';
    byPerson[who] = byPerson[who] || { total: 0, paid: 0 };
    byPerson[who].total += Number(e.amount);
    if (e.paid) byPerson[who].paid += Number(e.amount);
  }
  const people = Object.entries(byPerson).sort((a, b) => b[1].total - a[1].total);

  return `<div class="card"><h2>Relatório financeiro</h2>
    <div class="toolbar"><label>Período
      <select data-finance-period="1">
        <option value="all"${financePeriod === 'all' ? ' selected' : ''}>Geral (tudo)</option>
        ${months.map(m => `<option value="${m}"${financePeriod === m ? ' selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}
      </select></label>
      <label>Tipo de serviço
      <select data-finance-kind="1">
        <option value="all"${selectedKind === 'all' ? ' selected' : ''}>Todos os serviços</option>
        ${kinds.map(kind => `<option value="${esc(kind)}"${selectedKind === kind ? ' selected' : ''}>${esc(kind)}</option>`).join('')}
      </select></label></div>
    <div class="stats">
      <div class="card"><b>${cash(received)}</b><span>Recebido dos clientes</span></div>
      ${(rentalsReceived || rentalsPending) && selectedKind !== RENTALS_KIND ? `<div class="card"><b>${cash(rentalsReceived)}</b><span>De ensaios/locações (recebido)</span></div>` : ''}
      <div class="card"><b>${cash(costsPaid)}</b><span>Cachês e custos pagos</span></div>
      <div class="card"><b>${cash(received - costsPaid)}</b><span>Ficou com o estúdio (caixa)</span></div>
      <div class="card"><b>${cash(costs - costsPaid)}</b><span>A pagar</span></div>
      ${pendingReceipts ? `<div class="card"><b>${cash(pendingReceipts)}</b><span>Recebimentos pendentes</span></div>` : ''}
      ${financePeriod === 'all' ? `<div class="card"><b>${cash(contract)}</b><span>${selectedKind === RENTALS_KIND ? 'Total de ensaios/locações' : 'Total contratado'}</span></div>
      <div class="card"><b>${cash(contract - allReceived)}</b><span>Restante a receber</span></div>
      <div class="card"><b>${cash(contract - costs)}</b><span>Margem estimada</span></div>` : ''}
    </div>
    <h3>Caixa por tipo de serviço</h3>
    ${kindRows.map(([kind, v]) => `<div class="item"><div><b>${esc(kind)}</b>
      <span>caixa <b>${cash(v.received - v.costsPaid)}</b> · recebido ${cash(v.received)} · custos pagos ${cash(v.costsPaid)} · a receber ${cash(v.toReceive)} · a pagar ${cash(v.toPay)}</span></div>
      <span class="actions"><button class="secondary" data-finance-kind-set="${esc(kind)}">${selectedKind === kind ? 'Filtrado ✓' : 'Filtrar'}</button></span></div>`).join('')
      || '<p>Nenhum movimento financeiro neste período.</p>'}
    <p><small>O caixa de cada tipo é o recebido menos os cachês e custos pagos daquele tipo. Ensaios/locações sem projeto entram separados.</small></p>
    <h3>Quanto cada um recebeu</h3>
    ${people.map(([who, v]) => `<div class="item"><div><b>${esc(who)}</b>
      <span>total ${cash(v.total)} · pago ${cash(v.paid)} · a pagar ${cash(v.total - v.paid)}</span></div></div>`).join('')
      || '<p>Nenhum cachê ou custo neste filtro.</p>'}
    <p><small>Nos lançamentos de custo, escolha em “Pago a” quem recebeu. Lançamentos antigos entram pelo nome da descrição.</small></p>
  </div>`;
}

function finance() {
  if (!admin()) return '';
  const projectOptions = data.projects.map(p => `<option value="${esc(p.id)}"${String(p.id) === String(financePid) ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  return `${financeReport()}
    <div class="toolbar"><label>Projeto <select id="financeProject"><option value="">Selecione</option>${projectOptions}</select></label>
    <button id="template">Aplicar modelo CD 15 faixas (R$ 3.000)</button></div>
    <div id="financeResult" class="card"><p>Selecione um projeto para ver o financeiro.</p></div>`;
}

function financeDetail(pid) {
  const f = data.project_finance.find(x => x.project_id === pid);
  const entries = data.finance_entries.filter(x => x.project_id === pid);
  const receipts = data.project_receipts.filter(x => x.project_id === pid);
  const sum = entries.reduce((s, r) => s + Number(r.amount), 0);
  const paid = entries.filter(x => x.paid).reduce((s, r) => s + Number(r.amount), 0);
  const contract = Number(f?.contract_amount || 0);
  const received = receipts.filter(x => x.received).reduce((s, r) => s + Number(r.amount), 0);
  const pendingReceipts = receipts.filter(x => !x.received).reduce((s, r) => s + Number(r.amount), 0);
  const remaining = contract - received;
  const margin = contract - sum;
  return `<h2>${esc(project(pid))}</h2>
    <form id="contractForm" class="finance-contract"><label>Valor contratado (R$)
    <input name="contract_amount" type="number" step="0.01" min="0" value="${f ? esc(f.contract_amount) : ''}" placeholder="Informe o valor" required></label>
    <button type="submit">${f ? 'Salvar alteração de valor' : 'Definir valor do projeto'}</button></form>
    ${f ? `<div class="stats">
      <div class="card"><b>${cash(contract)}</b><span>Valor contratado</span></div>
      <div class="card"><b>${cash(received)}</b><span>Já recebido do cliente</span></div>
      <div class="card"><b>${cash(remaining)}</b><span>Restante a receber</span></div>
      <div class="card"><b>${cash(margin)}</b><span>Margem estimada</span></div></div>
    <p>Cachês e custos: <b>${cash(sum)}</b> · Pagos: ${cash(paid)} · A pagar: ${cash(sum - paid)}${pendingReceipts ? ` · Recebimentos pendentes lançados: ${cash(pendingReceipts)}` : ''}. A margem não representa lucro líquido definitivo.</p>` : ''}
    <h3>Recebimentos do cliente</h3>
    ${receiptsReady ? '<div class="toolbar"><button data-new-receipt="1">+ Novo recebimento</button></div>' : '<p>Para ativar os recebimentos, rode o comando de criação da tabela que o Ginga te passou no SQL Editor do Supabase.</p>'}
    ${receipts.map(r => `<div class="item"><div><b>${esc(r.label)}</b><span>${cash(r.amount)} · ${r.received ? 'Recebido' : 'Pendente'}</span></div>
      <span class="actions"><button class="secondary" data-receipt-toggle="${esc(r.id)}">${r.received ? 'Recebido ✓' : 'Marcar recebido'}</button>
      <button class="secondary" data-edit-receipt="${esc(r.id)}">Editar</button>
      <button class="danger" data-delete-receipt="${esc(r.id)}">Excluir</button></span></div>`).join('')
      || (receiptsReady ? '<p>Nenhum recebimento lançado. Lance a entrada do cliente aqui.</p>' : '')}
    <h3>Cachês e custos</h3>
    <div class="toolbar"><button data-new-entry="1">+ Novo lançamento</button></div>
    ${entries.map(e => `<div class="item"><div><b>${esc(e.label)}</b><span>${e.person ? 'para ' + esc(e.person) + ' · ' : ''}${esc(e.kind)} · ${cash(e.amount)}</span></div>
      <span class="actions"><button class="secondary" data-payment="${esc(e.id)}">${e.paid ? 'Pago ✓' : 'Marcar pago'}</button>
      <button class="secondary" data-edit-entry="${esc(e.id)}">Editar</button>
      <button class="danger" data-delete-entry="${esc(e.id)}">Excluir</button></span></div>`).join('')
      || '<p>Este projeto ainda não tem lançamentos de custo.</p>'}`;
}

async function saveContract(e, pid) {
  e.preventDefault();
  if (!admin() || !pid) return;
  const amount = Number(new FormData(e.currentTarget).get('contract_amount'));
  if (!Number.isFinite(amount) || amount < 0) return alert('Informe um valor válido.');
  const { error } = await db.from('project_finance')
    .upsert({ project_id: pid, contract_amount: amount, updated_at: new Date().toISOString() }, { onConflict: 'project_id' });
  if (valid(error)) { await load(); showFinance(pid); }
}

function showFinance(pid) {
  const host = document.querySelector('#financeResult');
  if (!host) return;
  host.innerHTML = pid ? financeDetail(pid) : '<p>Selecione um projeto para ver o financeiro.</p>';
  const form = host.querySelector('#contractForm');
  if (form) form.onsubmit = e => saveContract(e, pid);
}

function entryForm(pid, entry = null) {
  const fields = field('Descrição', 'label', 'text', `value="${esc(entry?.label || '')}" placeholder="Ex.: cachê do tecladista"`)
    + `<label>Pago a (quem recebeu)<input name="person" type="text" list="peopleSuggestions" value="${esc(entry?.person || '')}" placeholder="Ex.: Carlos"></label>
       <datalist id="peopleSuggestions">${data.profiles.map(pr => `<option value="${esc(pr.display_name)}"></option>`).join('')}</datalist>`
    + field('Tipo', 'kind', 'text', `value="${esc(entry?.kind || '')}" placeholder="Ex.: cachê, custo operacional"`)
    + field('Valor (R$)', 'amount', 'number', `min="0" step="0.01" value="${esc(entry?.amount ?? '')}"`)
    + `<label><input name="paid" type="checkbox" style="display:inline;width:auto"${entry?.paid ? ' checked' : ''}> Já pago</label>`;
  modal(entry ? 'Editar lançamento' : 'Novo lançamento', fields, async f => {
    const row = {
      label: f.get('label'), kind: f.get('kind'), person: f.get('person') || '',
      amount: Number(f.get('amount')), paid: !!f.get('paid'),
    };
    if (!Number.isFinite(row.amount) || row.amount < 0) return new Error('Informe um valor válido.');
    const run = r => entry
      ? db.from('finance_entries').update(r).eq('id', entry.id)
      : db.from('finance_entries').insert({ ...r, project_id: pid });
    const first = await run(row);
    if (!first.error) return null;
    const { person, ...withoutPerson } = row;
    return (await run(withoutPerson)).error;
  }, async () => { await load(); showFinance(pid); });
}

const sections = [['dashboard', 'Painel'], ['clients', 'Clientes'], ['projects', 'Projetos'], ['ongoing', 'Em andamento'], ['delivered', 'Entregues'], ['tasks', 'Tarefas'], ['bookings', 'Agenda'], ['rentals', 'Ensaios'], ['rooms', 'Salas'], ['finance', 'Financeiro']];

function receiptForm(pid, receipt = null) {
  const fields = field('Descrição', 'label', 'text', `value="${esc(receipt?.label || '')}" placeholder="Ex.: Entrada 50%, parcela final"`)
    + field('Valor (R$)', 'amount', 'number', `min="0" step="0.01" value="${esc(receipt?.amount ?? '')}"`)
    + `<label><input name="received" type="checkbox" style="display:inline;width:auto"${receipt?.received ? ' checked' : ''}> Já recebido</label>`;
  modal(receipt ? 'Editar recebimento' : 'Novo recebimento', fields, async f => {
    const row = { label: f.get('label'), amount: Number(f.get('amount')), received: !!f.get('received') };
    if (!Number.isFinite(row.amount) || row.amount < 0) return new Error('Informe um valor válido.');
    return receipt
      ? (await db.from('project_receipts').update(row).eq('id', receipt.id)).error
      : (await db.from('project_receipts').insert({ ...row, project_id: pid })).error;
  }, async () => { await load(); showFinance(pid); });
}

function render() {
  root.innerHTML = `${head('Gestão colaborativa do estúdio')}
    <nav>${sections.filter(x => x[0] !== 'finance' || admin()).map(([id, n]) =>
      `<button class="${id === tab ? 'active' : ''}" data-tab="${id}">${n}</button>`).join('')}</nav>
    <main>${({ dashboard, clients, clientDetail, projects, ongoing, delivered, projectDetail, tasks, bookings, rentals, rooms, finance }[tab] || dashboard)()}</main>
    <footer>DR5 Manager — aplicativo on-line • Os dados são compartilhados pelo Supabase.</footer><div id="modalRoot"></div>`;
  document.querySelector('#logout').onclick = () => db.auth.signOut().then(() => { me = null; profile = null; loginPage(); });
  document.querySelectorAll('[data-tab]').forEach(e => e.onclick = () => { tab = e.dataset.tab; render(); });
  document.querySelectorAll('[data-open-project]').forEach(e => e.onclick = () => {
    backTab = tab === 'projectDetail' ? backTab : tab;
    selectedProjectId = e.dataset.openProject;
    tab = 'projectDetail';
    render();
  });
  document.querySelectorAll('[data-back]').forEach(e => e.onclick = () => { tab = backTab || 'projects'; render(); });
  document.querySelectorAll('[data-open-finance]').forEach(e => e.onclick = () => {
    financePid = e.dataset.openFinance;
    tab = 'finance';
    render();
  });
  document.querySelectorAll('[data-form]').forEach(e => e.onclick = () => form(e.dataset.form, e.dataset.project || '', e.dataset.client || '', e.dataset.service || ''));
  document.querySelectorAll('[data-open-client]').forEach(e => e.onclick = () => {
    selectedClientId = e.dataset.openClient;
    tab = 'clientDetail';
    render();
  });
  document.querySelectorAll('[data-back-clients]').forEach(e => e.onclick = () => { tab = 'clients'; render(); });
  document.querySelectorAll('[data-edit-client]').forEach(e => e.onclick = () => editClient(e.dataset.editClient));
  document.querySelectorAll('[data-delete-client]').forEach(e => e.onclick = () => deleteClient(e.dataset.deleteClient));
  document.querySelectorAll('[data-edit-project]').forEach(e => e.onclick = () => editProject(e.dataset.editProject));
  document.querySelectorAll('[data-delete-project]').forEach(e => e.onclick = () => deleteProject(e.dataset.deleteProject));
  document.querySelectorAll('[data-delete-task]').forEach(e => e.onclick = () => deleteTask(e.dataset.deleteTask));
  document.querySelectorAll('[data-update-task]').forEach(e => e.onclick = () => updateTask(e.dataset.updateTask));
  document.querySelectorAll('[data-edit-booking]').forEach(e => e.onclick = () => editBooking(e.dataset.editBooking));
  document.querySelectorAll('[data-cancel]').forEach(e => e.onclick = () => cancelBooking(e.dataset.cancel));
  document.querySelectorAll('[data-download-ics]').forEach(e => e.onclick = () => downloadIcs());
  document.querySelectorAll('[data-toggle-booking-paid]').forEach(e => e.onclick = async () => {
    const b = data.bookings.find(x => String(x.id) === e.dataset.toggleBookingPaid);
    if (!b) return;
    const { error } = await db.from('bookings').update({ paid: !b.paid }).eq('id', b.id);
    if (error) return alert('Não foi possível atualizar. Rode o comando das colunas client_id/amount/paid no SQL Editor do Supabase. (' + (error.message || 'erro') + ')');
    await refresh();
  });
  document.querySelectorAll('[data-finance-period]').forEach(e => e.onchange = () => { financePeriod = e.value; render(); });
  document.querySelectorAll('[data-finance-kind]').forEach(e => e.onchange = () => { financeKind = e.value; render(); });
  document.querySelectorAll('[data-finance-kind-set]').forEach(e => e.onclick = () => { financeKind = e.dataset.financeKindSet; render(); });
  document.querySelectorAll('[data-project-kind]').forEach(e => e.onchange = () => { projectKindFilter = e.value; render(); });
  document.querySelectorAll('[data-search]').forEach(e => e.oninput = () => {
    const key = e.dataset.search, value = e.value, pos = e.selectionStart;
    if (key === 'clients') searchClients = value;
    if (key === 'projects') searchProjects = value;
    if (key === 'tasks') searchTasks = value;
    render();
    const input = document.querySelector(`[data-search="${key}"]`);
    if (input) { input.focus(); input.setSelectionRange(pos, pos); }
  });
  document.querySelectorAll('[data-task-assignee]').forEach(e => e.onchange = () => { taskAssigneeFilter = e.value; render(); });
  document.querySelectorAll('[data-agenda-view]').forEach(e => e.onclick = () => { agendaView = e.dataset.agendaView; render(); });
  document.querySelectorAll('[data-week]').forEach(e => e.onclick = () => {
    weekOffset = e.dataset.week === '0' ? 0 : weekOffset + Number(e.dataset.week);
    render();
  });
  const saveStage = async (id, stage) => {
    const { error } = await db.from('projects').update({ stage }).eq('id', id);
    if (error) return alert('Não foi possível salvar a etapa. Rode o comando de criação das colunas stage/links no SQL Editor do Supabase. (' + (error.message || 'erro') + ')');
    await refresh();
  };
  document.querySelectorAll('[data-stage-select]').forEach(e => e.onchange = () => saveStage(e.dataset.stageSelect, e.value));
  document.querySelectorAll('[data-advance-stage]').forEach(e => e.onclick = () => {
    const p = data.projects.find(x => String(x.id) === e.dataset.advanceStage);
    const next = STAGES[STAGES.indexOf(stageOf(p)) + 1];
    if (next) saveStage(p.id, next);
  });
  document.querySelectorAll('[data-save-links]').forEach(e => e.onclick = async () => {
    const links = document.querySelector('#projectLinks')?.value || '';
    const { error } = await db.from('projects').update({ links }).eq('id', e.dataset.saveLinks);
    if (error) return alert('Não foi possível salvar os links. Rode o comando de criação das colunas stage/links no SQL Editor do Supabase. (' + (error.message || 'erro') + ')');
    await refresh();
  });
  if (tab === 'finance') {
    const sel = document.querySelector('#financeProject');
    sel.onchange = () => { financePid = sel.value; showFinance(sel.value); };
    if (financePid) showFinance(financePid);
    document.querySelector('#template').onclick = () => applyTemplate(sel.value);
    document.querySelector('#financeResult').onclick = async e => {
      const pid = sel.value;
      if (e.target.dataset.newReceipt) return receiptForm(pid);
      if (e.target.dataset.editReceipt) {
        const receipt = data.project_receipts.find(x => String(x.id) === e.target.dataset.editReceipt);
        if (receipt) receiptForm(pid, receipt);
        return;
      }
      if (e.target.dataset.deleteReceipt) {
        if (!confirm('Excluir este recebimento?')) return;
        const { error } = await db.from('project_receipts').delete().eq('id', e.target.dataset.deleteReceipt);
        if (valid(error)) { await load(); showFinance(pid); }
        return;
      }
      if (e.target.dataset.receiptToggle) {
        const x = data.project_receipts.find(r => String(r.id) === e.target.dataset.receiptToggle);
        if (!x) return;
        const { error } = await db.from('project_receipts').update({ received: !x.received }).eq('id', x.id);
        if (valid(error)) { await load(); showFinance(pid); }
        return;
      }
      if (e.target.dataset.newEntry) return entryForm(pid);
      if (e.target.dataset.editEntry) {
        const entry = data.finance_entries.find(x => String(x.id) === e.target.dataset.editEntry);
        if (entry) entryForm(pid, entry);
        return;
      }
      if (e.target.dataset.deleteEntry) {
        if (!confirm('Excluir este lançamento?')) return;
        const { error } = await db.from('finance_entries').delete().eq('id', e.target.dataset.deleteEntry);
        if (valid(error)) { await load(); showFinance(pid); }
        return;
      }
      const id = e.target.dataset.payment;
      if (!id) return;
      const x = data.finance_entries.find(x => String(x.id) === id);
      if (!x) return;
      const { error } = await db.from('finance_entries').update({ paid: !x.paid }).eq('id', id);
      if (valid(error)) { await load(); showFinance(pid); }
    };
  }
}

function modal(title, fields, submit, onSuccess = null) {
  const host = document.querySelector('#modalRoot');
  host.innerHTML = `<div class="overlay"><form id="modal" class="card"><h2>${esc(title)}</h2>${fields}
    <div class="toolbar"><button>Salvar</button><button class="secondary" type="button" id="close">Cancelar</button></div>
    <p id="modalError"></p></form></div>`;
  document.querySelector('#close').onclick = () => host.innerHTML = '';
  document.querySelector('#modal').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const error = await submit(f);
    if (error) document.querySelector('#modalError').textContent = error.message || String(error);
    else { host.innerHTML = ''; if (onSuccess) await onSuccess(); else await refresh(); }
  };
}

const field = (label, name, type = 'text', extra = '') => `<label>${label}<input name="${name}" type="${type}" ${extra} required></label>`;
const select = (label, name, options, required = true) => `<label>${label}<select name="${name}"${required ? ' required' : ''}>${options}</select></label>`;

const PROJECT_KINDS = ['CD promocional', 'EP / álbum', 'Single', 'Serviço avulso', 'Mixagem e masterização', 'Afinação de voz', 'Locação do estúdio'];
const PROJECT_STATUSES = ['Em andamento', 'Pendente', 'Em revisão', 'Concluído', 'Arquivado'];
const TASK_STATUSES = ['Pendente', 'Em andamento', 'Bloqueada', 'Em revisão', 'Concluída'];
const SERVICES = ['Produção musical', 'Captação', 'Edição', 'Afinação vocal', 'Mixagem', 'Masterização'];

function bookingFields(b = {}) {
  return select('Sala', 'room_id', opt(data.rooms, 'id', 'name', b.room_id))
    + select('Profissional', 'professional_id', opt(data.profiles, 'id', 'display_name', b.professional_id))
    + select('Projeto (opcional)', 'project_id',
        `<option value=""${!b.project_id ? ' selected' : ''}>Sem projeto</option>` + opt(data.projects, 'id', 'name', b.project_id), false)
    + select('Cliente (opcional, para ensaio/locação)', 'client_id',
        `<option value=""${!b.client_id ? ' selected' : ''}>Sem cliente</option>` + opt(data.clients, 'id', 'name', b.client_id), false)
    + `<label>O que será feito<input name="service" type="text" list="serviceSuggestions" value="${esc(b.service || '')}" placeholder="Ex.: captação de voz, mixagem da faixa 3" required></label>
       <datalist id="serviceSuggestions">${SERVICES.map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist>`
    + field('Início', 'starts_at', 'datetime-local', `value="${esc(localInput(b.starts_at))}"`)
    + '<label>Duração em horas (opcional — preencha para locação, ex.: 2)<input type="number" name="duration_hours" min="0.5" step="0.5" placeholder="Ex.: 2"></label>'
    + `<label>Fim (se não usar duração)<input type="datetime-local" name="ends_at" value="${esc(localInput(b.ends_at))}"></label>`
    + `<label>Valor (R$, opcional — para ensaio/locação)<input type="number" name="amount" min="0" step="0.01" value="${esc(b.amount ?? '')}" placeholder="Ex.: 400"></label>`
    + `<label><input name="paid" type="checkbox" style="display:inline;width:auto"${b.paid ? ' checked' : ''}> Já pago</label>`;
}

async function saveBooking(f, id = null) {
  const start = new Date(f.get('starts_at'));
  const duration = Number(f.get('duration_hours'));
  const end = duration > 0 ? new Date(start.getTime() + duration * 3600000) : new Date(f.get('ends_at'));
  if (!(start < end)) return new Error('Informe o fim ou a duração em horas (ex.: 2).');
  const row = {
    room_id: Number(f.get('room_id')), professional_id: f.get('professional_id'),
    project_id: f.get('project_id') || null, service: f.get('service'),
    starts_at: start.toISOString(), ends_at: end.toISOString(),
    client_id: f.get('client_id') || null,
    amount: Number(f.get('amount')) || 0, paid: !!f.get('paid'),
  };
  const run = r => id
    ? db.from('bookings').update(r).eq('id', id)
    : db.from('bookings').insert({ ...r, created_by: me.id });
  let { error } = await run(row);
  if (error && error.code !== '23P01') {
    const { client_id, amount, paid, ...basic } = row;
    ({ error } = await run(basic));
    if (!error && (row.client_id || row.amount > 0)) {
      alert('Reserva salva, mas cliente/valor não foram guardados. Rode o comando das colunas client_id/amount/paid no SQL Editor do Supabase.');
    }
  }
  if (error?.code === '23P01') return new Error('Horário ocupado: conflito de sala ou profissional.');
  return error;
}

function form(what, presetProjectId = '', presetClientId = '', presetService = '') {
  if (what === 'client') return modal('Novo cliente',
    field('Artista / cliente', 'name') + '<label>Contato<input name="contact" type="text"></label>',
    async f => (await db.from('clients').insert({ name: f.get('name'), contact: f.get('contact') || '', created_by: me.id })).error);

  if (what === 'project') {
    if (!data.clients.length) return alert('Cadastre primeiro um cliente.');
    return modal('Novo projeto',
      select('Cliente', 'client_id', opt(data.clients, 'id', 'name', presetClientId))
      + field('Nome do projeto', 'name')
      + select('Modalidade', 'kind', optionsFrom(PROJECT_KINDS))
      + `<label>O que é o serviço (opcional)<input name="detail" type="text" list="detailSuggestions" placeholder="Ex.: mixagem, masterização, só edição de voz"></label>
         <datalist id="detailSuggestions"><option value="Mixagem"></option><option value="Masterização"></option><option value="Mixagem e masterização"></option><option value="Só edição de voz"></option><option value="Captação de voz"></option><option value="Produção completa"></option></datalist>`
      + field('Quantidade de faixas', 'tracks', 'number', 'min="1" max="200" value="15"')
      + '<label>Horas de estúdio contratadas (opcional)<input type="number" name="studio_hours" min="0" step="0.5" placeholder="Ex.: 10"></label>'
      + field('Valor contratado (R$)', 'contract_amount', 'number', 'min="0" step="0.01" placeholder="Ex.: 3000"')
      + '<small>O valor ficará visível somente no Financeiro do administrador e poderá ser alterado depois.</small>'
      + '<label>Prazo (opcional)<input type="date" name="deadline"></label>',
      async f => {
        const { error } = await db.rpc('create_project_with_amount', {
          p_client_id: f.get('client_id'), p_name: f.get('name'), p_kind: f.get('kind'),
          p_tracks: Number(f.get('tracks')), p_deadline: f.get('deadline') || null,
          p_amount: Number(f.get('contract_amount')),
        });
        if (error) return error;
        const extra = {};
        const detail = String(f.get('detail') || '').trim();
        if (detail) extra.detail = detail;
        if (f.get('studio_hours')) extra.studio_hours = Number(f.get('studio_hours'));
        if (Object.keys(extra).length) {
          const { data: created } = await db.from('projects').select('id')
            .eq('client_id', f.get('client_id')).eq('name', f.get('name'))
            .order('created_at', { ascending: false }).limit(1);
          if (created?.[0]) await db.from('projects').update(extra).eq('id', created[0].id);
        }
        return null;
      });
  }

  if (what === 'task') {
    if (!admin()) return;
    if (!data.projects.length) return alert('Cadastre um projeto primeiro.');
    return modal('Distribuir tarefa',
      select('Projeto', 'project_id', opt(data.projects, 'id', 'name', presetProjectId))
      + field('Atividade', 'title')
      + select('Responsável', 'assignee',
          '<option value="">Não atribuído</option>' + opt(data.profiles, 'id', 'display_name'), false)
      + '<label>Faixa nº (opcional)<input type="number" name="track_number" min="1" max="200"></label>'
      + '<label>Prazo (opcional)<input type="date" name="deadline"></label>',
      async f => (await db.from('tasks').insert({
        project_id: f.get('project_id'), title: f.get('title'),
        assignee: f.get('assignee') || null,
        track_number: f.get('track_number') ? Number(f.get('track_number')) : null,
        deadline: f.get('deadline') || null,
      })).error);
  }

  if (what === 'booking') return modal('Agendar sala', bookingFields({ project_id: presetProjectId, service: presetService }), f => saveBooking(f));
}

function editClient(id) {
  const c = data.clients.find(x => String(x.id) === String(id));
  if (!c) return;
  modal('Editar cliente',
    field('Artista / cliente', 'name', 'text', `value="${esc(c.name)}"`)
    + `<label>Contato<input name="contact" type="text" value="${esc(c.contact || '')}"></label>`,
    async f => (await db.from('clients')
      .update({ name: f.get('name'), contact: f.get('contact') || '' }).eq('id', c.id)).error);
}

async function deleteClient(id) {
  const c = data.clients.find(x => String(x.id) === String(id));
  if (!c) return;
  const linked = data.projects.filter(p => String(p.client_id) === String(c.id));
  if (linked.length) {
    return alert(`Não dá pra apagar ${c.name} porque esse cliente tem ${linked.length} projeto(s) ligado(s). Apague ou transfira os projetos primeiro.`);
  }
  if (!confirm(`Apagar o cliente ${c.name}? Essa ação não tem volta.`)) return;
  const { data: deleted, error } = await db.from('clients').delete().eq('id', c.id).select();
  if (!error && !deleted?.length) {
    return alert('O banco não apagou esse cliente. Provavelmente falta a permissão de apagar na tabela de clientes do Supabase.');
  }
  if (error) {
    return alert(error.code === '23503'
      ? `Não dá pra apagar ${c.name} porque ainda existe projeto ou registro ligado a esse cliente.`
      : `Não foi possível apagar o cliente. (${error.message || 'erro desconhecido'})`);
  }
  await refresh();
}

async function deleteProject(id) {
  const p = data.projects.find(x => String(x.id) === String(id));
  if (!p) return;
  const linkedTasks = data.tasks.filter(x => String(x.project_id) === String(p.id)).length;
  const linkedBookings = data.bookings.filter(x => String(x.project_id) === String(p.id)).length;
  const linkedFinance = data.finance_entries.filter(x => String(x.project_id) === String(p.id)).length + data.project_receipts.filter(x => String(x.project_id) === String(p.id)).length;
  const linked = linkedTasks + linkedBookings + linkedFinance;
  if (linked) {
    return alert(`Não dá pra apagar o projeto ${p.name} porque ele tem registros ligados: ${linkedTasks} tarefa(s), ${linkedBookings} reserva(s) e ${linkedFinance} lançamento(s) financeiro(s). Apague esses registros primeiro, ou arquive o projeto em Editar.`);
  }
  if (!confirm(`Apagar o projeto ${p.name}? Essa ação não tem volta.`)) return;
  const { data: deleted, error } = await db.from('projects').delete().eq('id', p.id).select();
  if (!error && !deleted?.length) {
    return alert('O banco não apagou esse projeto. Provavelmente falta a permissão de apagar na tabela de projetos do Supabase.');
  }
  if (error) {
    return alert(error.code === '23503'
      ? `Não dá pra apagar o projeto ${p.name} porque ainda existe registro ligado a ele.`
      : `Não foi possível apagar o projeto. (${error.message || 'erro desconhecido'})`);
  }
  await refresh();
}

async function deleteTask(id) {
  const task = data.tasks.find(x => String(x.id) === String(id));
  if (!task) return;
  if (!confirm(`Apagar a tarefa ${task.title}? Essa ação não tem volta.`)) return;
  const { data: deleted, error } = await db.from('tasks').delete().eq('id', task.id).select();
  if (!error && !deleted?.length) {
    return alert('O banco não apagou essa tarefa. Provavelmente falta a permissão de apagar na tabela de tarefas do Supabase.');
  }
  if (error) return alert(`Não foi possível apagar a tarefa. (${error.message || 'erro desconhecido'})`);
  await refresh();
}

function editProject(id) {
  const p = data.projects.find(x => String(x.id) === String(id));
  if (!p) return;
  modal('Editar projeto',
    select('Cliente', 'client_id', opt(data.clients, 'id', 'name', p.client_id))
    + field('Nome do projeto', 'name', 'text', `value="${esc(p.name)}"`)
    + select('Modalidade', 'kind', optionsFrom(PROJECT_KINDS, p.kind || ''))
    + `<label>O que é o serviço (opcional)<input name="detail" type="text" list="detailSuggestions" value="${esc(p.detail || '')}" placeholder="Ex.: mixagem, masterização, só edição de voz"></label>
       <datalist id="detailSuggestions"><option value="Mixagem"></option><option value="Masterização"></option><option value="Mixagem e masterização"></option><option value="Só edição de voz"></option><option value="Captação de voz"></option><option value="Produção completa"></option></datalist>`
    + field('Quantidade de faixas', 'tracks', 'number', `min="1" max="200" value="${esc(p.tracks ?? '')}"`)
    + `<label>Horas de estúdio contratadas (opcional)<input type="number" name="studio_hours" min="0" step="0.5" value="${esc(p.studio_hours ?? '')}" placeholder="Ex.: 10"></label>`
    + select('Status', 'status', optionsFrom(PROJECT_STATUSES, p.status || ''))
    + select('Etapa de produção', 'stage', optionsFrom(STAGES, stageOf(p)))
    + `<label>Prazo (opcional)<input type="date" name="deadline" value="${esc(String(p.deadline || '').slice(0, 10))}"></label>`,
    async f => {
      const row = {
        client_id: f.get('client_id'), name: f.get('name'), kind: f.get('kind'),
        tracks: Number(f.get('tracks')), status: f.get('status'),
        deadline: f.get('deadline') || null, stage: f.get('stage'), detail: f.get('detail') || '',
        studio_hours: f.get('studio_hours') ? Number(f.get('studio_hours')) : null,
      };
      const first = await db.from('projects').update(row).eq('id', p.id);
      if (!first.error) return null;
      const { stage, detail, studio_hours, ...withoutStage } = row;
      return (await db.from('projects').update(withoutStage).eq('id', p.id)).error;
    });
}

async function updateTask(id) {
  const t = data.tasks.find(x => String(x.id) === String(id));
  if (!t) return;
  const statusAndNotes = select('Status', 'status', optionsFrom(TASK_STATUSES, t.status || ''))
    + `<label>Observações<textarea name="notes" rows="4">${esc(t.notes)}</textarea></label>`;
  if (!admin()) {
    return modal('Atualizar tarefa', statusAndNotes,
      async f => (await db.from('tasks')
        .update({ status: f.get('status'), notes: f.get('notes') }).eq('id', t.id)).error);
  }
  modal('Atualizar tarefa',
    field('Atividade', 'title', 'text', `value="${esc(t.title)}"`)
    + select('Responsável', 'assignee',
        `<option value=""${!t.assignee ? ' selected' : ''}>Não atribuído</option>`
        + opt(data.profiles, 'id', 'display_name', t.assignee), false)
    + `<label>Faixa nº (opcional)<input type="number" name="track_number" min="1" max="200" value="${esc(t.track_number ?? '')}"></label>`
    + `<label>Prazo (opcional)<input type="date" name="deadline" value="${esc(String(t.deadline || '').slice(0, 10))}"></label>`
    + statusAndNotes,
    async f => (await db.from('tasks').update({
      title: f.get('title'), assignee: f.get('assignee') || null,
      track_number: f.get('track_number') ? Number(f.get('track_number')) : null,
      deadline: f.get('deadline') || null,
      status: f.get('status'), notes: f.get('notes'),
    }).eq('id', t.id)).error);
}

function editBooking(id) {
  const b = data.bookings.find(x => String(x.id) === String(id));
  if (!b) return;
  modal('Editar reserva', bookingFields(b), f => saveBooking(f, b.id));
}

async function cancelBooking(id) {
  if (!confirm('Cancelar esta reserva?')) return;
  const { error } = await db.from('bookings').delete().eq('id', id);
  if (valid(error)) await refresh();
}

async function applyTemplate(pid) {
  if (!pid) return alert('Selecione um projeto.');
  if (!confirm('Aplicar o modelo de R$ 3.000? Isso substitui os lançamentos e pagamentos existentes deste projeto.')) return;
  const { error } = await db.rpc('apply_cd15_template', { p_project_id: pid });
  if (valid(error)) { await load(); showFinance(pid); }
}

let busy = false;
async function refresh() {
  if (busy) return;
  busy = true;
  try { if (await load()) render(); } catch (e) { if (!profile) loadErrorPage(); } finally { busy = false; }
}

let channel = null;
const withTimeout = (promise, ms = 12000) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
]);
function loadErrorPage() {
  root.innerHTML = `<main class="auth card">${logoImg('logo-auth')}<h1>DR5 Manager</h1>
    <p>Não foi possível carregar agora. Confira sua internet e tente de novo.</p>
    <button id="retryLoad">Tentar de novo</button></main>`;
  document.querySelector('#retryLoad').onclick = () => { root.innerHTML = '<main class="auth card"><p>Carregando...</p></main>'; start(); };
}
async function start() {
  try {
    if (window.location.hash.includes('type=recovery')) { recoveryPage(); return; }
    const { data: { session } } = await withTimeout(db.auth.getSession());
    const user = session?.user;
    if (!user) { loginPage(); return; }
    me = user;
    const r = await withTimeout(db.from('profiles').select('*').eq('id', me.id).single());
    if (r.error || !r.data) {
      root.innerHTML = '<main class="card">Não foi possível carregar o perfil. Consulte o administrador.</main>';
      return;
    }
    profile = r.data;
    await refresh();
    if (channel) await db.removeChannel(channel);
    channel = db.channel('dr5-updates');
    for (const table of ['clients', 'projects', 'tasks', 'bookings', 'project_finance', 'finance_entries', 'project_receipts']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => refresh());
    }
    channel.subscribe();
  } catch (e) {
    loadErrorPage();
  }
}

if (!configured) {
  root.innerHTML = `<main class="auth card">${logoImg('logo-auth')}<h1>Configuração necessária</h1><p>Preencha <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> no arquivo <code>.env</code> e publique novamente.</p></main>`;
} else {
  start();
  db.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') recoveryPage();
    if (event === 'SIGNED_OUT') { me = null; profile = null; loginPage(); }
  });
}
