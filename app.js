const { SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_DOMAIN } = window.APP_CONFIG;
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ================= CONSTANTES ================= */
const LIMITE_SIMULTANEO = 2;   // alerta quando mais de N líderes estiverem fora no mesmo dia
const STATUS_LABEL = { planejada: 'Prevista', aprovada: 'Confirmada', cancelada: 'Cancelada' };
const DAY_MS = 864e5;
const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const ROUTES = ['calendario', 'lancar', 'lideres'];
const UNDO_MS = 6000;
const AREAS = ['DSI', 'DIT'];   // para incluir uma área nova, adicione aqui

// Feriados municipais/estaduais: acrescente { data: 'MM-DD', nome: 'Nome' }
const FERIADOS_LOCAIS = [];
const FERIADOS_FIXOS = [
  ['01-01', 'Confraternização Universal'],
  ['04-21', 'Tiradentes'],
  ['05-01', 'Dia do Trabalho'],
  ['09-07', 'Independência do Brasil'],
  ['10-12', 'Nossa Senhora Aparecida'],
  ['11-02', 'Finados'],
  ['11-15', 'Proclamação da República'],
  ['11-20', 'Dia Nacional de Zumbi e da Consciência Negra'],
  ['12-25', 'Natal'],
];

/* ================= ESTADO ================= */
const state = {
  me: null,
  leaders: [],
  vacations: [],
  route: 'calendario',
  gran: 'ano',
  anchor: new Date(),
  filters: { area: '', status: 'ativos' },
  regFilters: { leader: '', status: '', year: '' },
  hiddenIds: new Set(),      // períodos excluídos aguardando "Desfazer"
  feeds: [],
  editingId: null,
  editingLeaderId: null,
};
let drag = null;
let pendingDel = null;
const touched = new Set();   // campos do formulário que o usuário já mexeu
let submitTried = false;

/* ================= UTILIDADES ================= */
const $ = (sel) => document.querySelector(sel);
const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (iso) => parseISO(iso).toLocaleDateString('pt-BR');
const fmtShort = (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const mesNome = (d) => d.toLocaleDateString('pt-BR', { month: 'long' });
const diasCorridos = (aISO, bISO) => Math.round((parseISO(bISO) - parseISO(aISO)) / DAY_MS) + 1;
const leaderOf = (id) => state.leaders.find((l) => l.id === id);
const nameOf = (id) => leaderOf(id)?.name || '—';
const isAdmin = () => state.me?.role === 'admin';
const areaValida = (a) => (AREAS.includes(a) ? a : '');  // áreas antigas fora da lista viram 'sem área'

function countBusinessDays(a, b) {
  let n = 0;
  for (let d = new Date(a); d <= b; d = addDays(d, 1)) if (isBusinessDay(d)) n++;
  return n;
}
function retornoDe(endISO) {
  let r = addDays(parseISO(endISO), 1);
  while (!isBusinessDay(r)) r = addDays(r, 1);
  return toISO(r);
}

/* ================= FERIADOS (Fase 4) ================= */
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

const holidayCache = {};
function feriadosDoAno(ano) {
  if (holidayCache[ano]) return holidayCache[ano];
  const map = new Map();
  const add = (d, nome) => map.set(toISO(d), nome);
  FERIADOS_FIXOS.forEach(([md, nome]) => add(new Date(ano, +md.slice(0, 2) - 1, +md.slice(3)), nome));
  const p = pascoa(ano);
  add(addDays(p, -48), 'Carnaval (segunda)');
  add(addDays(p, -47), 'Carnaval (terça)');
  add(addDays(p, -2), 'Sexta-feira Santa');
  add(addDays(p, 60), 'Corpus Christi');
  FERIADOS_LOCAIS.forEach((f) => add(new Date(ano, +f.data.slice(0, 2) - 1, +f.data.slice(3)), f.nome));
  return (holidayCache[ano] = map);
}
const holidayName = (d) => feriadosDoAno(d.getFullYear()).get(toISO(d)) || null;
const isHoliday = (d) => !!holidayName(d);
const isBusinessDay = (d) => !isWeekend(d) && !isHoliday(d);

/* ================= MENSAGENS (Fase 5) ================= */
let flashTimer;
function flash(msg, type = 'ok') {
  const el = $('#flash');
  $('#flash-text').textContent = msg;
  el.className = `flash ${type}`;
  el.hidden = false;
  clearTimeout(flashTimer);
  // Sucessos somem sozinhos; avisos e erros ficam até o usuário fechar
  if (type === 'ok') flashTimer = setTimeout(() => (el.hidden = true), 4000);
}
$('#flash-close').onclick = () => { $('#flash').hidden = true; };

function showToast(msg) {
  $('#toast-text').textContent = msg;
  $('#toast').hidden = false;
}
function hideToast() { $('#toast').hidden = true; }

/* ================= VISTAS E ROTAS ================= */
function showView(view) {
  $('#login').hidden = view !== 'login';
  $('#denied').hidden = view !== 'denied';
  $('#top').hidden = view !== 'app';
  $('#app').hidden = view !== 'app';
}

function currentRoute() {
  const h = location.hash.replace(/^#\//, '');
  return ROUTES.includes(h) ? h : 'calendario';
}

function showRoute(r) {
  if (r === 'lideres' && !isAdmin()) r = 'calendario';
  state.route = r;
  $('#view-calendario').hidden = r !== 'calendario';
  $('#view-lancar').hidden = r !== 'lancar';
  $('#view-lideres').hidden = r !== 'lideres';
  document.querySelectorAll('#nav button').forEach((b) => {
    const on = b.dataset.route === r;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

document.querySelectorAll('#nav button').forEach((b) => {
  b.onclick = () => { location.hash = '#/' + b.dataset.route; };
});
window.addEventListener('hashchange', () => showRoute(currentRoute()));

/* ================= AUTENTICAÇÃO ================= */
$('#btn-login').onclick = () =>
  sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + window.location.pathname,
      queryParams: { hd: ALLOWED_DOMAIN, prompt: 'select_account' },
    },
  });

const logout = () => sb.auth.signOut();
$('#btn-logout').onclick = logout;
$('#btn-logout-denied').onclick = logout;

sb.auth.onAuthStateChange((_event, session) => {
  // setTimeout evita chamadas ao Supabase dentro do próprio callback de auth
  setTimeout(() => (session ? start(session) : showView('login')), 0);
});

async function start(session) {
  const email = session.user.email.toLowerCase();
  const { data, error } = await sb
    .from('leaders').select('*').eq('email', email).eq('active', true).maybeSingle();
  if (error || !data) return showView('denied');

  state.me = data;
  $('#who').textContent = data.name;
  $('#btn-route-lideres').hidden = !isAdmin();
  showView('app');
  await loadData();
  renderAll();
  showRoute(currentRoute());
}

/* ================= DADOS ================= */
async function loadData() {
  const [l, v] = await Promise.all([
    sb.from('leaders').select('*').order('name'),
    sb.from('vacations').select('*').order('start_date'),
  ]);
  if (l.error || v.error) return flash('Erro ao carregar dados: ' + (l.error || v.error).message, 'error');
  state.leaders = l.data;
  state.vacations = v.data;
  if (isAdmin()) {
    const f = await sb.from('calendar_feeds').select('*').order('created_at', { ascending: false });
    state.feeds = f.error ? [] : f.data;
  }
}

function renderAll() {
  renderFilterOptions();
  renderCalendar();
  renderSummary();
  renderForm();
  renderVacList();
  renderAdmin();
}

/* ================= RESUMO (cards) ================= */
function renderSummary() {
  const t = new Date();
  const today = toISO(t);
  const weekEnd = toISO(addDays(t, (7 - t.getDay()) % 7));
  const in30 = toISO(addDays(t, 30));
  const act = state.vacations.filter((v) => v.status !== 'cancelada' && !state.hiddenIds.has(v.id));
  const agora = act.filter((v) => v.start_date <= today && v.end_date >= today);
  const semana = act.filter((v) => { const ret = retornoDe(v.end_date); return ret >= today && ret <= weekEnd; });
  const prox = act.filter((v) => v.start_date > today && v.start_date <= in30);

  const lista = (arr) => arr.map((v) =>
    `<li><strong>${esc(nameOf(v.leader_id))}</strong> · ${fmtShort(v.start_date)}–${fmtShort(v.end_date)}</li>`
  ).join('') || '<li class="muted">Ninguém.</li>';

  $('#n-hoje').textContent = agora.length;
  $('#l-hoje').innerHTML = lista(agora);
  $('#n-semana').textContent = semana.length;
  $('#l-semana').innerHTML = lista(semana);
  $('#n-30').textContent = prox.length;
  $('#l-30').innerHTML = lista(prox);
}

/* ================= FILTROS ================= */
function renderFilterOptions() {
  const areas = AREAS;
  const sel = $('#flt-area');
  sel.innerHTML = '<option value="">Todas as áreas</option>' +
    areas.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
  sel.value = areas.includes(state.filters.area) ? state.filters.area : '';
  state.filters.area = sel.value;
  $('#flt-status').value = state.filters.status;
}

function visibleLeaders() {
  return state.leaders.filter((l) => l.active && (!state.filters.area || l.area === state.filters.area));
}

function filteredVacs() {
  const visIds = new Set(visibleLeaders().map((l) => l.id));
  return state.vacations.filter((v) => {
    if (state.hiddenIds.has(v.id) || !visIds.has(v.leader_id)) return false;
    if (state.filters.status === 'ativos') return v.status !== 'cancelada';
    return v.status === state.filters.status;
  });
}

/* ================= CALENDÁRIO (Fase 3 e 4) ================= */
function getRange() {
  const a = state.anchor;
  if (state.gran === 'ano') {
    return { start: new Date(a.getFullYear(), 0, 1), end: new Date(a.getFullYear(), 11, 31) };
  }
  if (state.gran === 'trimestre') {
    const m0 = Math.floor(a.getMonth() / 3) * 3;
    return { start: new Date(a.getFullYear(), m0, 1), end: new Date(a.getFullYear(), m0 + 3, 0) };
  }
  return { start: new Date(a.getFullYear(), a.getMonth(), 1), end: new Date(a.getFullYear(), a.getMonth() + 1, 0) };
}

function rangeTitle(r) {
  if (state.gran === 'ano') return String(r.start.getFullYear());
  if (state.gran === 'trimestre') return `${capital(mesNome(r.start))} – ${capital(mesNome(r.end))} de ${r.end.getFullYear()}`;
  return `${capital(mesNome(r.start))} de ${r.start.getFullYear()}`;
}

function step(n) {
  const a = state.anchor;
  if (state.gran === 'ano') state.anchor = new Date(a.getFullYear() + n, 0, 1);
  else if (state.gran === 'trimestre') state.anchor = new Date(a.getFullYear(), a.getMonth() + 3 * n, 1);
  else state.anchor = new Date(a.getFullYear(), a.getMonth() + n, 1);
  renderCalendar();
}

// O CSP bloqueia o atributo style vindo do HTML; o layout é aplicado depois, via CSSOM.
function applyLayout(root) {
  root.querySelectorAll('[data-left]').forEach((el) => {
    el.style.setProperty('left', el.dataset.left + '%');
    if (el.dataset.width) el.style.setProperty('width', el.dataset.width + '%');
  });
  root.querySelectorAll('[data-minw]').forEach((el) => el.style.setProperty('min-width', el.dataset.minw + 'px'));
  root.querySelectorAll('[data-opacity]').forEach((el) => el.style.setProperty('opacity', el.dataset.opacity));
}

function renderCalendar() {
  const r = getRange();
  const N = diasCorridos(toISO(r.start), toISO(r.end));
  const pct = (i) => (i / N) * 100;
  const w = (n) => (n / N) * 100;
  const idxOf = (d) => Math.round((d - r.start) / DAY_MS);
  const rStart = toISO(r.start);
  const rEnd = toISO(r.end);
  const hoje = new Date();
  const todayISO = toISO(hoje);

  $('#cal-title').textContent = rangeTitle(r);
  document.querySelectorAll('[data-gran]').forEach((b) => {
    const on = b.dataset.gran === state.gran;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });

  // Cabeçalho: meses (ano/trimestre) ou dias (mês)
  let head = '';
  if (state.gran === 'mes') {
    for (let i = 0; i < N; i++) {
      const d = addDays(r.start, i);
      const iso = toISO(d);
      const cls = [isWeekend(d) ? 'we' : '', isHoliday(d) ? 'hol' : '', iso === todayISO ? 'today' : ''].join(' ');
      const tip = fmt(iso) + (holidayName(d) ? ' · ' + holidayName(d) : '');
      head += `<span class="hd ${cls}" data-left="${pct(i)}" data-width="${w(1)}" title="${esc(tip)}">` +
        `<b>${d.getDate()}</b><small>${WEEKDAY_SHORT[d.getDay()]}</small></span>`;
    }
  } else {
    for (let i = 0; i < N;) {
      const d = addDays(r.start, i);
      const len = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1;
      head += `<span class="hd month" data-left="${pct(i)}" data-width="${w(len)}">${capital(mesNome(d).slice(0, 3))}</span>`;
      i += len;
    }
  }

  // Fundo: fins de semana e feriados, mais a linha de hoje
  let bg = '';
  for (let i = 0; i < N; i++) {
    const d = addDays(r.start, i);
    if (isHoliday(d)) bg += `<span class="bg hol" data-left="${pct(i)}" data-width="${w(1)}"></span>`;
    else if (isWeekend(d)) bg += `<span class="bg we" data-left="${pct(i)}" data-width="${w(1)}"></span>`;
  }
  const ti = idxOf(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()));
  if (ti >= 0 && ti < N) bg += `<span class="today-line" data-left="${pct(ti)}"></span>`;

  // Linhas por líder, com barras contínuas
  const leaders = visibleLeaders();
  const vacs = filteredVacs();
  const minW = state.gran === 'mes' ? 1240 : state.gran === 'trimestre' ? 960 : 1400;
  const rows = leaders.map((L) => {
    const canDrag = isAdmin() || L.id === state.me.id;
    const bars = vacs
      .filter((v) => v.leader_id === L.id && v.start_date <= rEnd && v.end_date >= rStart)
      .map((v) => {
        const a = Math.max(0, idxOf(parseISO(v.start_date)));
        const b = Math.min(N - 1, idxOf(parseISO(v.end_date)));
        const past = v.end_date < todayISO;
        const label = `${fmtShort(v.start_date)}–${fmtShort(v.end_date)}`;
        const aria = `${L.name}: ${fmt(v.start_date)} a ${fmt(v.end_date)}, ${STATUS_LABEL[v.status]}`;
        return `<button type="button" class="bar ${v.status}${past ? ' past' : ''}" ` +
          `data-left="${pct(a)}" data-width="${w(b - a + 1)}" data-id="${v.id}" aria-label="${esc(aria)}">` +
          `<span>${label}</span></button>`;
      }).join('');
    return `<div class="cal-row">` +
      `<div class="cal-name">${esc(L.name)}<small>${esc(areaValida(L.area))}</small></div>` +
      `<div class="cal-track${canDrag ? ' drag' : ''}" data-leader="${L.id}">${bg}${bars}<span class="sel-box" hidden></span></div>` +
      `</div>`;
  }).join('');

  // Totais por dia (fora) e feriados
  const outBy = new Array(N).fill(0);
  for (const v of state.vacations) {
    if (v.status === 'cancelada' || state.hiddenIds.has(v.id)) continue;
    if (!leaders.some((l) => l.id === v.leader_id)) continue;
    const a = Math.max(0, idxOf(parseISO(v.start_date)));
    const b = Math.min(N - 1, idxOf(parseISO(v.end_date)));
    for (let i = a; i <= b; i++) outBy[i]++;
  }
  const Y = Math.max(leaders.length, 1);
  let tot = '';
  let holMarks = '';
  for (let i = 0; i < N; i++) {
    const d = addDays(r.start, i);
    const hn = holidayName(d);
    if (hn) holMarks += `<span class="hol-mark" data-left="${pct(i)}" data-width="${w(1)}" title="${esc(fmt(toISO(d)) + ' · ' + hn)}"></span>`;
    const c = outBy[i];
    if (!c) continue;
    const over = c > LIMITE_SIMULTANEO;
    const alpha = (0.3 + 0.7 * (c / Y)).toFixed(2);
    const tip = `${fmt(toISO(d))}: ${c} de ${Y} líderes fora${over ? ' (acima do limite)' : ''}`;
    tot += `<span class="tot${over ? ' over' : ''}" data-left="${pct(i)}" data-width="${w(1)}" data-opacity="${alpha}" ` +
      `title="${esc(tip)}">${state.gran === 'mes' ? c : ''}</span>`;
  }

  $('#cal-grid').innerHTML = `<div class="cal" data-minw="${minW}">` +
    `<div class="cal-row head"><div class="cal-name">Líder</div><div class="cal-track">${head}</div></div>` +
    (rows || '<div class="cal-row"><div class="cal-name muted">Nenhum líder para mostrar</div></div>') +
    `<div class="cal-row totals"><div class="cal-name">Feriados</div><div class="cal-track hol-track">${holMarks}</div></div>` +
    `<div class="cal-row totals"><div class="cal-name">Fora por dia<small>alerta acima de ${LIMITE_SIMULTANEO}</small></div>` +
    `<div class="cal-track tot-track">${tot}</div></div>` +
    `</div>`;
  $('#cal-grid').dataset.n = N;
  $('#cal-grid').dataset.start = rStart;
  applyLayout($('#cal-grid'));

  renderMobileList(vacs.filter((v) => v.start_date <= rEnd && v.end_date >= rStart));
}

function renderMobileList(vacs) {
  const list = $('#cal-list');
  const sorted = vacs.slice().sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (!sorted.length) {
    list.innerHTML = '<p class="muted pad">Nenhuma férias neste período.</p>';
    return;
  }
  const todayISO = toISO(new Date());
  let html = '';
  let lastKey = '';
  for (const v of sorted) {
    const d = parseISO(v.start_date);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (key !== lastKey) {
      html += `<h3 class="m-month">${capital(mesNome(d))} de ${d.getFullYear()}</h3>`;
      lastKey = key;
    }
    html += `<button type="button" class="m-item${v.end_date < todayISO ? ' past' : ''}" data-id="${v.id}">` +
      `<strong>${esc(nameOf(v.leader_id))}</strong>` +
      `<span>${fmt(v.start_date)} a ${fmt(v.end_date)} · <span class="badge ${v.status}">${STATUS_LABEL[v.status]}</span></span>` +
      (v.coverage ? `<small>Cobertura: ${esc(v.coverage)}</small>` : '') +
      `</button>`;
  }
  list.innerHTML = html;
}

// Controles do calendário
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#today-btn').onclick = () => { state.anchor = new Date(); renderCalendar(); };
document.querySelectorAll('[data-gran]').forEach((b) => {
  b.onclick = () => { state.gran = b.dataset.gran; renderCalendar(); };
});
$('#flt-area').onchange = (e) => { state.filters.area = e.target.value; renderCalendar(); };
$('#flt-status').onchange = (e) => { state.filters.status = e.target.value; renderCalendar(); };
$('#btn-new').onclick = () => { resetForm(); location.hash = '#/lancar'; showRoute('lancar'); };

// Arrastar sobre a própria linha para criar período
const grid = $('#cal-grid');
const idxFromEvent = (e, track, N) => {
  const rect = track.getBoundingClientRect();
  const x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width - 1);
  return Math.floor((x / rect.width) * N);
};
function paintSel() {
  const sel = drag.track.querySelector('.sel-box');
  const lo = Math.min(drag.a, drag.b), hi = Math.max(drag.a, drag.b);
  sel.hidden = false;
  sel.style.left = `${(lo / drag.N) * 100}%`;
  sel.style.width = `${((hi - lo + 1) / drag.N) * 100}%`;
}
grid.addEventListener('pointerdown', (e) => {
  const track = e.target.closest('.cal-track.drag');
  if (!track || e.button !== 0 || e.target.closest('.bar')) return;
  const N = Number(grid.dataset.n);
  const start = parseISO(grid.dataset.start);
  const idx = idxFromEvent(e, track, N);
  drag = { track, leaderId: track.dataset.leader, a: idx, b: idx, N, start };
  track.setPointerCapture(e.pointerId);
  paintSel();
});
grid.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.b = idxFromEvent(e, drag.track, drag.N);
  paintSel();
});
grid.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.track.querySelector('.sel-box').hidden = true;
  const lo = Math.min(d.a, d.b), hi = Math.max(d.a, d.b);
  openFormWithRange(d.leaderId, toISO(addDays(d.start, lo)), toISO(addDays(d.start, hi)));
});
grid.addEventListener('pointercancel', () => {
  if (!drag) return;
  drag.track.querySelector('.sel-box').hidden = true;
  drag = null;
});

/* ================= PAINEL DE DETALHES (Fase 3) ================= */
function openPanel(id) {
  const v = state.vacations.find((x) => x.id === id);
  if (!v) return;
  const L = leaderOf(v.leader_id);
  const corridos = diasCorridos(v.start_date, v.end_date);
  const uteis = countBusinessDays(parseISO(v.start_date), parseISO(v.end_date));
  $('#panel-title').textContent = L ? L.name : 'Período';
  $('#panel-body').innerHTML = `<dl class="details">
      <dt>Período</dt><dd>${fmt(v.start_date)} a ${fmt(v.end_date)}</dd>
      <dt>Duração</dt><dd>${corridos} dias corridos · ${uteis} dias úteis</dd>
      <dt>Situação</dt><dd><span class="badge ${v.status}">${STATUS_LABEL[v.status]}</span></dd>
      <dt>Cobertura</dt><dd>${esc(v.coverage || '—')}</dd>
      <dt>Observações</dt><dd>${esc(v.notes || '—')}</dd>
    </dl>`;
  $('#panel-actions').innerHTML = rowActions(v) ||
    '<p class="muted">Somente o líder ou um admin pode alterar este período.</p>';
  $('#panel').hidden = false;
  $('#panel-close').focus();
}
function closePanel() { $('#panel').hidden = true; }
$('#panel-close').onclick = closePanel;

/* ================= FORMULÁRIO DE LANÇAMENTO (Fases 1 e 2) ================= */
const formEl = () => $('#vac-form');

function computeInfo(f) {
  if (!f.start.value || !f.end.value || f.end.value < f.start.value) return null;
  const a = parseISO(f.start.value);
  const b = parseISO(f.end.value);
  const corridos = diasCorridos(f.start.value, f.end.value);
  const uteis = countBusinessDays(a, b);
  return { corridos, uteis, retorno: toISO(addDays(b, 1)) };
}

function updateCounter() {
  const f = formEl();
  const info = computeInfo(f);
  const retro = !!f.end.value && f.end.value < toISO(new Date());
  $('#f-retro').hidden = !retro;
  if (!info) { $('#f-counter').textContent = 'Informe início e fim para ver a duração.'; return; }
  const ret = parseISO(retornoDe(f.end.value));
  const dia = `${WEEKDAY_SHORT[ret.getDay()]}, ${pad(ret.getDate())}/${pad(ret.getMonth() + 1)}`;
  const verbo = retro ? 'retornou na' : 'retorna na';
  $('#f-counter').textContent = `${info.corridos} dias corridos · ${info.uteis} dias úteis · ${verbo} ${dia}`;
}

function checkForm() {
  const f = formEl();
  const errs = {};
  if (!f.start.value) errs.start = 'Informe a data de início.';
  if (!f.end.value) errs.end = 'Informe a data de fim.';
  else if (f.start.value && f.end.value < f.start.value) errs.end = 'O fim não pode ser anterior ao início.';
  for (const name of ['start', 'end']) {
    document.querySelector(`[data-err="${name}"]`).textContent =
      (touched.has(name) || submitTried) && errs[name] ? errs[name] : '';
  }
  return Object.keys(errs).length === 0;
}

function updateCoverageWarning() {
  const f = formEl();
  const warn = $('#cover-warn');
  warn.hidden = true;
  const cover = f.coverage.value;
  if (!cover || !f.start.value || !f.end.value || f.end.value < f.start.value) return;
  const sub = state.leaders.find((l) => l.name === cover);
  if (!sub) return;
  const clash = state.vacations.some((v) =>
    v.leader_id === sub.id && v.status !== 'cancelada' && !state.hiddenIds.has(v.id) &&
    v.start_date <= f.end.value && v.end_date >= f.start.value);
  if (clash) {
    warn.textContent = `Atenção: ${cover} também estará de férias em parte deste período.`;
    warn.hidden = false;
  }
}

function renderCoverOptions(value) {
  const sel = $('#f-cover');
  const names = state.leaders.filter((l) => l.active).map((l) => l.name);
  if (value && !names.includes(value)) names.push(value); // preserva texto antigo
  sel.innerHTML = '<option value="">— nenhuma —</option>' +
    names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  sel.value = value || '';
}

function refreshFormState() {
  const f = formEl();
  f.end.min = f.start.value || '';
  checkForm();
  updateCounter();
  updateCoverageWarning();
}

function renderForm() {
  const sel = $('#f-leader');
  const choices = isAdmin() ? state.leaders.filter((l) => l.active) : [state.me];
  const current = sel.value;
  sel.innerHTML = choices.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
  sel.value = choices.some((l) => l.id === current) ? current : state.me.id;
  sel.hidden = !isAdmin();
  $('#f-leader-static').hidden = isAdmin();
  $('#f-leader-static').textContent = state.me.name;
  renderCoverOptions($('#f-cover').value);
  refreshFormState();
}

function resetForm() {
  state.editingId = null;
  touched.clear();
  submitTried = false;
  formEl().reset();
  $('#form-title').textContent = 'Novo período de férias';
  renderForm();
}
$('#btn-cancel-edit').onclick = resetForm;

function startEdit(v) {
  state.editingId = v.id;
  touched.clear();
  submitTried = false;
  $('#form-title').textContent = 'Editar período';
  renderForm();
  const f = formEl();
  f.leader.value = v.leader_id;
  f.start.value = v.start_date;
  f.end.value = v.end_date;
  f.status.value = v.status === 'cancelada' ? 'planejada' : v.status;
  renderCoverOptions(v.coverage || '');
  f.notes.value = v.notes || '';
  refreshFormState();
  if (v.status === 'cancelada') flash('Este período estava cancelado. Ao salvar, ele volta como Prevista.', 'warn');
  location.hash = '#/lancar';
  showRoute('lancar');
}

function openFormWithRange(leaderId, startISO, endISO) {
  resetForm();
  const f = formEl();
  if (isAdmin()) f.leader.value = leaderId;
  f.start.value = startISO;
  f.end.value = endISO;
  touched.add('start');
  touched.add('end');
  refreshFormState();
  flash('Período pré-preenchido a partir do calendário. Revise e salve.');
  location.hash = '#/lancar';
  showRoute('lancar');
}

// Atalhos de duração (dias corridos, contando o primeiro dia)
document.querySelectorAll('[data-days]').forEach((btn) => {
  btn.onclick = () => {
    const f = formEl();
    touched.add('start');
    if (!f.start.value) return refreshFormState();
    f.end.value = toISO(addDays(parseISO(f.start.value), Number(btn.dataset.days) - 1));
    touched.add('end');
    refreshFormState();
  };
});

['input', 'change'].forEach((evt) =>
  formEl().addEventListener(evt, (e) => {
    if (e.target.name) touched.add(e.target.name);
    refreshFormState();
  }));

function countOut(startISO, endISO) {
  const set = new Set();
  for (const v of state.vacations) {
    if (v.status !== 'cancelada' && v.start_date <= endISO && v.end_date >= startISO) set.add(v.leader_id);
  }
  return set.size;
}

formEl().addEventListener('submit', async (e) => {
  e.preventDefault();
  submitTried = true;
  if (!checkForm()) return flash('Corrija os campos destacados.', 'error');
  const f = e.target;
  const payload = {
    leader_id: isAdmin() ? f.leader.value : state.me.id,
    start_date: f.start.value,
    end_date: f.end.value,
    status: f.status.value || 'planejada',
    coverage: f.coverage.value || null,
    notes: f.notes.value.trim() || null,
  };
  const { error } = state.editingId
    ? await sb.from('vacations').update(payload).eq('id', state.editingId)
    : await sb.from('vacations').insert(payload);
  if (error) {
    // 23P01 = violação da regra de não sobreposição
    return flash(error.code === '23P01'
      ? 'Este líder já tem férias registradas nesse período.'
      : 'Erro ao salvar: ' + error.message, 'error');
  }
  resetForm();
  await loadData();
  renderAll();
  // Aviso informativo, nunca bloqueante
  const n = countOut(payload.start_date, payload.end_date);
  const Y = state.leaders.filter((l) => l.active).length;
  flash(`Salvo. Neste período, ${n} de ${Y} líderes estarão fora.`, n > LIMITE_SIMULTANEO ? 'warn' : 'ok');
});

/* ================= REGISTROS ================= */
function renderRegFilterOptions() {
  const ls = isAdmin() ? state.leaders : [state.me];
  $('#rf-leader').innerHTML = '<option value="">Todos os líderes</option>' +
    ls.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join('');
  $('#rf-leader').value = state.regFilters.leader;
  const anos = [...new Set([new Date().getFullYear(), ...state.vacations.map((v) => +v.start_date.slice(0, 4))])]
    .sort((a, b) => b - a);
  $('#rf-year').innerHTML = '<option value="">Todos os anos</option>' +
    anos.map((y) => `<option value="${y}">${y}</option>`).join('');
  $('#rf-year').value = state.regFilters.year;
  $('#rf-status').value = state.regFilters.status;
}

function rowActions(v) {
  if (!(isAdmin() || v.leader_id === state.me.id)) return '';
  const statusBtn = v.status === 'cancelada'
    ? `<button class="ghost" data-act="status" data-id="${v.id}" data-value="planejada">Reativar</button>`
    : `<button class="ghost" data-act="status" data-id="${v.id}" data-value="cancelada">Cancelar</button>`;
  return `<button class="ghost" data-act="edit" data-id="${v.id}">Editar</button> ${statusBtn} ` +
    `<button class="danger" data-act="del" data-id="${v.id}">Excluir</button>`;
}

function renderVacList() {
  renderRegFilterOptions();
  const f = state.regFilters;
  const rows = state.vacations
    .filter((v) => !state.hiddenIds.has(v.id) && (isAdmin() || v.leader_id === state.me.id))
    .filter((v) => (!f.leader || v.leader_id === f.leader) &&
      (!f.status || v.status === f.status) &&
      (!f.year || v.start_date.startsWith(f.year)))
    .sort((a, b) => b.start_date.localeCompare(a.start_date))
    .map((v) => `<tr>
      <td>${esc(nameOf(v.leader_id))}</td>
      <td>${fmt(v.start_date)}</td>
      <td>${fmt(v.end_date)}</td>
      <td>${countBusinessDays(parseISO(v.start_date), parseISO(v.end_date))}</td>
      <td><span class="badge ${v.status}">${STATUS_LABEL[v.status]}</span></td>
      <td>${esc(v.coverage || '')}${v.notes
        ? ` <span class="note-dot" title="${esc(v.notes)}" aria-label="Tem observações">✎</span>` : ''}</td>
      <td class="actions-cell">${rowActions(v)}</td>
    </tr>`).join('');
  $('#vac-rows').innerHTML = rows || '<tr><td colspan="7" class="muted">Nenhum registro encontrado.</td></tr>';
}
$('#rf-leader').onchange = (e) => { state.regFilters.leader = e.target.value; renderVacList(); };
$('#rf-status').onchange = (e) => { state.regFilters.status = e.target.value; renderVacList(); };
$('#rf-year').onchange = (e) => { state.regFilters.year = e.target.value; renderVacList(); };

/* ================= AÇÕES (status, excluir com desfazer) ================= */
async function setStatus(id, status) {
  const { error } = await sb.from('vacations').update({ status }).eq('id', id);
  if (error) return flash(error.code === '23P01'
    ? 'Já existe férias registradas nesse período.'
    : 'Erro: ' + error.message, 'error');
  closePanel();
  flash(status === 'cancelada' ? 'Período cancelado.' : 'Período reativado como Prevista.');
  await loadData();
  renderAll();
}

function scheduleDelete(id) {
  flushPendingDelete();
  state.hiddenIds.add(id);
  closePanel();
  const timer = setTimeout(flushPendingDelete, UNDO_MS);
  pendingDel = { id, timer };
  renderAll();
  showToast('Período excluído.');
}

async function flushPendingDelete() {
  if (!pendingDel) return;
  const { id, timer } = pendingDel;
  clearTimeout(timer);
  pendingDel = null;
  hideToast();
  const { error } = await sb.from('vacations').delete().eq('id', id);
  state.hiddenIds.delete(id);
  if (error) flash('Erro ao excluir: ' + error.message, 'error');
  await loadData();
  renderAll();
}

function undoDelete() {
  if (!pendingDel) return;
  const { id, timer } = pendingDel;
  clearTimeout(timer);
  pendingDel = null;
  state.hiddenIds.delete(id);
  hideToast();
  renderAll();
  flash('Exclusão desfeita.');
}
$('#toast-undo').onclick = undoDelete;

async function handleAction(act, id, value) {
  if (act === 'edit') {
    const v = state.vacations.find((x) => x.id === id);
    if (v) startEdit(v);
    return;
  }
  if (act === 'status') return setStatus(id, value);
  if (act === 'del') return scheduleDelete(id);
  if (act === 'lead-edit') return startLeaderEdit(id);
  if (act === 'lead-toggle') return toggleLeader(id, value);
  if (act === 'feed-revoke') return revokeFeed(id);
}

document.addEventListener('click', (e) => {
  const item = e.target.closest('.bar, .m-item');
  if (item) return openPanel(item.dataset.id);
  const btn = e.target.closest('[data-act]');
  if (btn) handleAction(btn.dataset.act, btn.dataset.id, btn.dataset.value);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });

/* ================= ADMIN: LÍDERES (Fase 5) ================= */
function feedUrl(token) {
  const base = (window.APP_CONFIG.FEED_BASE_URL || '').replace(/\/$/, '');
  return `${base}/feed/${token}.ics`;
}

function renderFeeds() {
  const warn = $('#feed-config-warn');
  const configurado = !!window.APP_CONFIG.FEED_BASE_URL && !window.APP_CONFIG.FEED_BASE_URL.includes('SEU-SUBDOMINIO');
  warn.hidden = configurado;
  $('#feed-rows').innerHTML = state.feeds.map((f) => {
    const ativo = !f.revoked_at;
    const url = feedUrl(f.token);
    return `<tr>
      <td>${esc(f.label)}</td>
      <td>${esc(f.area || 'Todas')}</td>
      <td>${fmt(f.created_at.slice(0, 10))}</td>
      <td>${ativo ? 'Ativo' : 'Revogado'}</td>
      <td>${ativo && configurado ? `<input type="text" readonly class="link-input" value="${esc(url)}" aria-label="Link do calendário ${esc(f.label)}">` : '—'}</td>
      <td class="actions-cell">${ativo ? `<button class="danger" data-act="feed-revoke" data-id="${f.id}">Revogar</button>` : ''}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">Nenhum calendário gerado.</td></tr>';
}

function renderFeedAreaOptions() {
  $('#feed-area').innerHTML = '<option value="">Todas as áreas</option>' +
    AREAS.map((a) => `<option value="${a}">${a}</option>`).join('');
}

function renderAdmin() {
  if (!isAdmin()) return;
  renderFeeds();
  $('#lead-rows').innerHTML = state.leaders.map((l) => {
    const self = l.id === state.me.id;
    const note = self && l.active ? '<div class="lead-note">Você não pode desativar a própria conta.</div>' : '';
    const toggle = l.active
      ? `<button class="ghost" data-act="lead-toggle" data-id="${l.id}" data-value="off" ${self ? 'disabled' : ''}>Desativar</button>`
      : `<button class="ghost" data-act="lead-toggle" data-id="${l.id}" data-value="on">Reativar</button>`;
    return `<tr>
      <td>${esc(l.name)}${self ? ' <span class="muted">(você)</span>' : ''}</td>
      <td>${esc(l.email)}</td>
      <td>${esc(areaValida(l.area) || '—')}</td>
      <td>${l.role === 'admin' ? 'Admin' : 'Líder'}</td>
      <td>${l.active ? 'Ativo' : 'Inativo'}</td>
      <td class="actions-cell">
        <button class="ghost" data-act="lead-edit" data-id="${l.id}">Editar</button>
        ${toggle}${note}
      </td>
    </tr>`;
  }).join('');
}

function startLeaderEdit(id) {
  const l = leaderOf(id);
  if (!l) return;
  state.editingLeaderId = id;
  const f = $('#lead-form');
  f.name.value = l.name;
  f.email.value = l.email;
  f.email.disabled = true;
  renderLeaderAreaOptions(l.area);
  f.role.value = l.role;
  $('#lead-form-title').textContent = 'Editar líder';
  $('#lead-submit').textContent = 'Salvar alterações';
  $('#lead-cancel').hidden = false;
  f.name.focus();
}

function renderLeaderAreaOptions(value) {
  const sel = $('#lead-area');
  sel.innerHTML = '<option value="">— sem área —</option>' +
    AREAS.map((a) => `<option value="${a}">${a}</option>`).join('');
  sel.value = areaValida(value);
}

function resetLeaderForm() {
  state.editingLeaderId = null;
  const f = $('#lead-form');
  f.reset();
  f.email.disabled = false;
  renderLeaderAreaOptions('');
  $('#lead-form-title').textContent = 'Cadastrar líder';
  $('#lead-submit').textContent = 'Cadastrar';
  $('#lead-cancel').hidden = true;
}
$('#lead-cancel').onclick = resetLeaderForm;

$('#lead-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const name = f.name.value.trim();
  const area = f.area.value || null;
  const role = f.role.value;
  if (!name) return flash('Informe o nome.', 'error');

  if (state.editingLeaderId) {
    if (state.editingLeaderId === state.me.id && role !== 'admin') {
      return flash('Você não pode remover o próprio perfil de admin.', 'error');
    }
    const { error } = await sb.from('leaders').update({ name, area, role }).eq('id', state.editingLeaderId);
    if (error) return flash('Erro: ' + error.message, 'error');
    flash('Líder atualizado.');
  } else {
    const email = f.email.value.trim().toLowerCase();
    if (!email) return flash('Informe o e-mail.', 'error');
    const { error } = await sb.from('leaders').insert({ name, email, area, role });
    if (error) return flash(error.code === '23505' ? 'Este e-mail já está cadastrado.' : 'Erro: ' + error.message, 'error');
    flash('Líder cadastrado.');
  }
  resetLeaderForm();
  await loadData();
  renderAll();
});

async function toggleLeader(id, value) {
  if (id === state.me.id) return flash('Você não pode desativar a própria conta.', 'error');
  const active = value === 'on';
  if (!active) {
    const today = toISO(new Date());
    const futuras = state.vacations.filter((v) => v.leader_id === id && v.status !== 'cancelada' && v.end_date >= today).length;
    if (futuras && !confirm(`Este líder tem ${futuras} período(s) futuro(s). Desativá-lo mesmo assim?`)) return;
  }
  const { error } = await sb.from('leaders').update({ active }).eq('id', id);
  if (error) return flash('Erro: ' + error.message, 'error');
  flash(active ? 'Líder reativado.' : 'Líder desativado.');
  await loadData();
  renderAll();
}

renderLeaderAreaOptions('');

/* ================= FEEDS .ics (Fase B) ================= */
$('#feed-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const label = f.label.value.trim();
  if (!label) return flash('Informe um nome para o calendário.', 'error');
  const { error } = await sb.from('calendar_feeds').insert({
    label,
    area: f.area.value || null,
    created_by: state.me.id,
  });
  if (error) return flash('Erro ao gerar o link: ' + error.message, 'error');
  f.reset();
  renderFeedAreaOptions();
  flash('Link gerado. Copie o endereço na tabela abaixo.');
  await loadData();
  renderAll();
});

async function revokeFeed(id) {
  if (!confirm('Revogar este link? Quem assina deixará de receber atualizações.')) return;
  const { error } = await sb.from('calendar_feeds').update({ revoked_at: new Date().toISOString() }).eq('id', id);
  if (error) return flash('Erro ao revogar: ' + error.message, 'error');
  flash('Link revogado.');
  await loadData();
  renderAll();
}

renderFeedAreaOptions();

// Seleciona o link inteiro ao focar (sem onfocus inline, que o CSP bloqueia)
document.addEventListener('focusin', (e) => { if (e.target.classList?.contains('link-input')) e.target.select(); });
