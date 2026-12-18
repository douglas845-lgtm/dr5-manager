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
let financePid = '';
let backTab = 'projects';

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
  const ongoing = data.projects.filter(p => p.status !== 'Concluído' && p.status !== 'Arquivado').length;
  const pending = data.tasks.filter(t => t.status !== 'Concluída').length;
  const b = data.bookings.filter(x => x.starts_at >= new Date().toISOString()).length;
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
    <div class="card"><h2>Projetos recentes</h2>${data.projects.slice().reverse().slice(0, 10).map(p =>
      `<div class="item"><button type="button" class="linklike" data-open-project="${esc(p.id)}"><b>${esc(p.name)}</b></button><span>${esc(p.kind)} · ${esc(p.tracks)} faixa(s) · ${esc(p.status)}</span></div>`).join('') || 'Ainda não há projetos.'}</div>`;
}

function clients() {
  return `<div class="toolbar"><button data-form="client">+ Novo cliente</button></div>
    <div class="card"><h2>Clientes</h2>${data.clients.map(c =>
      `<div class="item"><div><b>${esc(c.name)}</b><span>${esc(c.contact)} · cadastrado por ${esc(name(c.created_by))}</span></div>
      ${canEdit(c) ? `<span class="actions"><button class="secondary" data-edit-client="${esc(c.id)}">Editar</button><button class="danger" data-delete-client="${esc(c.id)}">Apagar</button></span>` : ''}</div>`).join('') || 'Nenhum cliente cadastrado.'}</div>`;
}

const projectItem = p =>
  `<div class="item"><div><button type="button" class="linklike" data-open-project="${esc(p.id)}"><b>${esc(p.name)}</b></button><span>${esc(data.clients.find(c => c.id === p.client_id)?.name || '')} · ${esc(p.kind)} · ${esc(p.tracks)} faixa(s) · ${esc(p.status)}${p.deadline ? ' · Prazo: ' + esc(p.deadline) : ''}</span></div>
  <span class="actions"><button class="secondary" data-open-project="${esc(p.id)}">Abrir</button>${canEdit(p) ? `<button class="secondary" data-edit-project="${esc(p.id)}">Editar</button>` : ''}${admin() ? `<button class="danger" data-delete-project="${esc(p.id)}">Apagar</button>` : ''}</span></div>`;

function projects() {
  return `<div class="toolbar"><button data-form="project">+ Novo projeto</button></div>
    <div class="card"><h2>Projetos</h2>${data.projects.map(projectItem).join('') || 'Nenhum projeto cadastrado.'}</div>`;
}

function ongoing() {
  const list = data.projects.filter(p => p.status !== 'Concluído' && p.status !== 'Arquivado');
  return `<div class="card"><h2>Projetos em andamento (${list.length})</h2>${list.map(projectItem).join('') || 'Nenhum projeto em andamento.'}</div>`;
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
      <button data-open-finance="${esc(p.id)}">Abrir financeiro completo</button></div>`;
  }
  return `<div class="toolbar"><button class="secondary" data-back="1">‹ Voltar</button>
      ${canEdit(p) ? `<button class="secondary" data-edit-project="${esc(p.id)}">Editar projeto</button>` : ''}
      ${admin() ? `<button class="danger" data-delete-project="${esc(p.id)}">Apagar</button>` : ''}</div>
    <div class="card"><h2>${esc(p.name)}</h2>
      <p><b>Cliente:</b> ${esc(client?.name || '—')}${client?.contact ? ` · ${esc(client.contact)}` : ''}</p>
      <p><b>Status:</b> ${esc(p.status)} · <b>Modalidade:</b> ${esc(p.kind)} · <b>Faixas:</b> ${esc(p.tracks)}${p.deadline ? ` · <b>Prazo:</b> ${esc(p.deadline)}` : ''}</p>
      <p><b>Tarefas:</b> ${done} de ${tasks.length} concluída(s)</p></div>
    <div class="card"><h2>Tarefas do projeto</h2>
      ${admin() ? `<div class="toolbar"><button data-form="task" data-project="${esc(p.id)}">+ Nova tarefa neste projeto</button></div>` : ''}
      ${tasks.map(x =>
      `<div class="item"><div><b>${esc(x.title)}</b><span>${esc(name(x.assignee))} · ${esc(x.status)}${x.deadline ? ' · ' + esc(x.deadline) : ''}</span></div>
      <span class="actions">${admin() || x.assignee === me.id ? `<button class="secondary" data-update-task="${esc(x.id)}">Atualizar</button>` : ''}${admin() ? `<button class="danger" data-delete-task="${esc(x.id)}">Apagar</button>` : ''}</span></div>`).join('')
      || 'Nenhuma tarefa neste projeto.'}</div>
    <div class="card"><h2>Sessões e reservas</h2>
      <div class="toolbar"><button data-form="booking" data-project="${esc(p.id)}">+ Nova reserva neste projeto</button></div>
      ${bookings.map(bookingItem).join('') || 'Nenhuma reserva neste projeto.'}</div>
    ${financeSummary}`;
}

function tasks() {
  return `${admin() ? '<div class="toolbar"><button data-form="task">+ Distribuir tarefa</button></div>' : ''}
    <div class="card"><h2>Tarefas — todos visualizam</h2>${data.tasks.map(t =>
      `<div class="item"><div><b>${esc(t.title)}</b><span>${esc(project(t.project_id))} · ${esc(name(t.assignee))} · ${esc(t.status)}${t.deadline ? ' · ' + esc(t.deadline) : ''}</span></div>
      <span class="actions">${admin() || t.assignee === me.id ? `<button class="secondary" data-update-task="${esc(t.id)}">Atualizar</button>` : ''}${admin() ? `<button class="danger" data-delete-task="${esc(t.id)}">Apagar</button>` : ''}</span></div>`).join('') || 'Nenhuma tarefa cadastrada.'}</div>`;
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
  <span>${short(b.starts_at)} até ${short(b.ends_at)} · ${esc(name(b.professional_id))} · ${esc(project(b.project_id))}</span></div>
  <span class="actions"><a class="buttonlike secondary" href="${esc(googleCalendarLink(b))}" target="_blank" rel="noopener">Google Agenda</a>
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
  return `<div class="toolbar"><button data-form="booking">+ Nova reserva</button>
    <button class="secondary" data-download-ics="1">Baixar agenda (.ics)</button></div>
    <div class="card"><h2>Agenda compartilhada</h2><p>Toque em <b>Google Agenda</b> numa reserva para adicioná-la à sua agenda do Google, ou baixe o arquivo .ics com todas as reservas futuras e importe no Google Agenda.</p>
    ${data.bookings.slice().sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map(bookingItem).join('') || 'Sem reservas.'}</div>`;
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

function finance() {
  if (!admin()) return '';
  const projectOptions = data.projects.map(p => `<option value="${esc(p.id)}"${String(p.id) === String(financePid) ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  return `<div class="toolbar"><label>Projeto <select id="financeProject"><option value="">Selecione</option>${projectOptions}</select></label>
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
    ${entries.map(e => `<div class="item"><div><b>${esc(e.label)}</b><span>${esc(e.kind)} · ${cash(e.amount)}</span></div>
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
  const fields = field('Descrição', 'label', 'text', `value="${esc(entry?.label || '')}"`)
    + field('Tipo', 'kind', 'text', `value="${esc(entry?.kind || '')}" placeholder="Ex.: cachê, custo operacional"`)
    + field('Valor (R$)', 'amount', 'number', `min="0" step="0.01" value="${esc(entry?.amount ?? '')}"`)
    + `<label><input name="paid" type="checkbox" style="display:inline;width:auto"${entry?.paid ? ' checked' : ''}> Já pago</label>`;
  modal(entry ? 'Editar lançamento' : 'Novo lançamento', fields, async f => {
    const row = {
      label: f.get('label'), kind: f.get('kind'),
      amount: Number(f.get('amount')), paid: !!f.get('paid'),
    };
    if (!Number.isFinite(row.amount) || row.amount < 0) return new Error('Informe um valor válido.');
    return entry
      ? (await db.from('finance_entries').update(row).eq('id', entry.id)).error
      : (await db.from('finance_entries').insert({ ...row, project_id: pid })).error;
  }, async () => { await load(); showFinance(pid); });
}

const sections = [['dashboard', 'Painel'], ['clients', 'Clientes'], ['projects', 'Projetos'], ['ongoing', 'Em andamento'], ['tasks', 'Tarefas'], ['bookings', 'Agenda'], ['rooms', 'Salas'], ['finance', 'Financeiro']];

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
    <main>${({ dashboard, clients, projects, ongoing, projectDetail, tasks, bookings, rooms, finance }[tab] || dashboard)()}</main>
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
  document.querySelectorAll('[data-form]').forEach(e => e.onclick = () => form(e.dataset.form, e.dataset.project || ''));
  document.querySelectorAll('[data-edit-client]').forEach(e => e.onclick = () => editClient(e.dataset.editClient));
  document.querySelectorAll('[data-delete-client]').forEach(e => e.onclick = () => deleteClient(e.dataset.deleteClient));
  document.querySelectorAll('[data-edit-project]').forEach(e => e.onclick = () => editProject(e.dataset.editProject));
  document.querySelectorAll('[data-delete-project]').forEach(e => e.onclick = () => deleteProject(e.dataset.deleteProject));
  document.querySelectorAll('[data-delete-task]').forEach(e => e.onclick = () => deleteTask(e.dataset.deleteTask));
  document.querySelectorAll('[data-update-task]').forEach(e => e.onclick = () => updateTask(e.dataset.updateTask));
  document.querySelectorAll('[data-edit-booking]').forEach(e => e.onclick = () => editBooking(e.dataset.editBooking));
  document.querySelectorAll('[data-cancel]').forEach(e => e.onclick = () => cancelBooking(e.dataset.cancel));
  document.querySelectorAll('[data-download-ics]').forEach(e => e.onclick = () => downloadIcs());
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

const PROJECT_KINDS = ['CD promocional', 'EP / álbum', 'Single', 'Serviço avulso'];
const PROJECT_STATUSES = ['Em andamento', 'Pendente', 'Em revisão', 'Concluído', 'Arquivado'];
const TASK_STATUSES = ['Pendente', 'Em andamento', 'Bloqueada', 'Em revisão', 'Concluída'];
const SERVICES = ['Produção musical', 'Captação', 'Edição', 'Afinação vocal', 'Mixagem', 'Masterização'];

function bookingFields(b = {}) {
  return select('Sala', 'room_id', opt(data.rooms, 'id', 'name', b.room_id))
    + select('Profissional', 'professional_id', opt(data.profiles, 'id', 'display_name', b.professional_id))
    + select('Projeto (opcional)', 'project_id',
        `<option value=""${!b.project_id ? ' selected' : ''}>Sem projeto</option>` + opt(data.projects, 'id', 'name', b.project_id), false)
    + `<label>O que será feito<input name="service" type="text" list="serviceSuggestions" value="${esc(b.service || '')}" placeholder="Ex.: captação de voz, mixagem da faixa 3" required></label>
       <datalist id="serviceSuggestions">${SERVICES.map(s => `<option value="${esc(s)}"></option>`).join('')}</datalist>`
    + field('Início', 'starts_at', 'datetime-local', `value="${esc(localInput(b.starts_at))}"`)
    + field('Fim', 'ends_at', 'datetime-local', `value="${esc(localInput(b.ends_at))}"`);
}

async function saveBooking(f, id = null) {
  const start = new Date(f.get('starts_at')), end = new Date(f.get('ends_at'));
  if (!(start < end)) return new Error('A data final deve ser posterior ao início.');
  const row = {
    room_id: Number(f.get('room_id')), professional_id: f.get('professional_id'),
    project_id: f.get('project_id') || null, service: f.get('service'),
    starts_at: start.toISOString(), ends_at: end.toISOString(),
  };
  const { error } = id
    ? await db.from('bookings').update(row).eq('id', id)
    : await db.from('bookings').insert({ ...row, created_by: me.id });
  if (error?.code === '23P01') return new Error('Horário ocupado: conflito de sala ou profissional.');
  return error;
}

function form(what, presetProjectId = '') {
  if (what === 'client') return modal('Novo cliente',
    field('Artista / cliente', 'name') + '<label>Contato<input name="contact" type="text"></label>',
    async f => (await db.from('clients').insert({ name: f.get('name'), contact: f.get('contact') || '', created_by: me.id })).error);

  if (what === 'project') {
    if (!data.clients.length) return alert('Cadastre primeiro um cliente.');
    return modal('Novo projeto',
      select('Cliente', 'client_id', opt(data.clients))
      + field('Nome do projeto', 'name')
      + select('Modalidade', 'kind', optionsFrom(PROJECT_KINDS))
      + field('Quantidade de faixas', 'tracks', 'number', 'min="1" max="200" value="15"')
      + field('Valor contratado (R$)', 'contract_amount', 'number', 'min="0" step="0.01" placeholder="Ex.: 3000"')
      + '<small>O valor ficará visível somente no Financeiro do administrador e poderá ser alterado depois.</small>'
      + '<label>Prazo (opcional)<input type="date" name="deadline"></label>',
      async f => (await db.rpc('create_project_with_amount', {
        p_client_id: f.get('client_id'), p_name: f.get('name'), p_kind: f.get('kind'),
        p_tracks: Number(f.get('tracks')), p_deadline: f.get('deadline') || null,
        p_amount: Number(f.get('contract_amount')),
      })).error);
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

  if (what === 'booking') return modal('Agendar sala', bookingFields({ project_id: presetProjectId }), f => saveBooking(f));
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
    + field('Quantidade de faixas', 'tracks', 'number', `min="1" max="200" value="${esc(p.tracks ?? '')}"`)
    + select('Status', 'status', optionsFrom(PROJECT_STATUSES, p.status || ''))
    + `<label>Prazo (opcional)<input type="date" name="deadline" value="${esc(String(p.deadline || '').slice(0, 10))}"></label>`,
    async f => (await db.from('projects').update({
      client_id: f.get('client_id'), name: f.get('name'), kind: f.get('kind'),
      tracks: Number(f.get('tracks')), status: f.get('status'),
      deadline: f.get('deadline') || null,
    }).eq('id', p.id)).error);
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
