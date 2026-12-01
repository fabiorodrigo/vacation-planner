import { buildIcs, foldLine, nextDayISO, escIcs } from '../worker/ics.mjs';

let ok = 0, bad = 0;
const check = (name, cond, detail = '') => {
  if (cond) { ok++; console.log('OK  ', name); }
  else { bad++; console.log('FAIL', name, detail); }
};

// Último dia precisa aparecer: 2027-01-26 -> DTEND 20270127
check('nextDayISO mês', nextDayISO('2027-01-26') === '2027-01-27');
check('nextDayISO virada de ano', nextDayISO('2026-12-31') === '2027-01-01');
check('nextDayISO fevereiro bissexto', nextDayISO('2028-02-28') === '2028-02-29');

const ics = buildIcs({
  name: 'Férias DSI',
  now: new Date('2026-12-01T12:00:00Z'),
  rows: [{ id: 'abc-1', leader_name: 'Fabio Rodrigo', leader_area: 'DSI', start_date: '2027-01-11',
           end_date: '2027-01-26', status: 'aprovada', coverage: 'Ana, Beto' }],
});
const unfolded = ics.replace(/\r\n /g, '');
check('DTSTART com VALUE=DATE', unfolded.includes('DTSTART;VALUE=DATE:20270111'));
check('DTEND exclusivo (dia 27)', unfolded.includes('DTEND;VALUE=DATE:20270127'));
check('TRANSP transparente', unfolded.includes('TRANSP:TRANSPARENT'));
check('UID estável por registro', unfolded.includes('UID:abc-1@ferias-dsi'));
check('DTSTAMP em UTC', unfolded.includes('DTSTAMP:20261201T120000Z'));
check('vírgula escapada na cobertura', unfolded.includes('Cobertura: Ana\\, Beto'));
check('quebra de linha escapada', unfolded.includes('Situação: Confirmada\\nCobertura'));
check('usa CRLF', ics.includes('\r\n') && !/[^\r]\n/.test(ics));

// Cancelada/ausente não entra: a query do Worker filtra, aqui só garantimos que o gerador não inventa eventos
check('um VEVENT por linha', (unfolded.match(/BEGIN:VEVENT/g) || []).length === 1);

// Dobra de linha: nenhuma linha física pode passar de 75 octetos
const longo = 'Férias · ' + 'Nome muito longo '.repeat(12) + '(DSI)';
const dobrado = foldLine(longo).split('\r\n');
check('linhas dobradas com até 75 octetos', dobrado.every((l) => new TextEncoder().encode(l).length <= 75),
  JSON.stringify(dobrado.map((l) => new TextEncoder().encode(l).length)));
check('dobra preserva o conteúdo', dobrado.join('').replace(/^ /gm, '').replace(/\r\n /g, '') === longo || dobrado.map((l, i) => i ? l.slice(1) : l).join('') === longo);

check('escIcs trata barra invertida', escIcs('a\\b') === 'a\\\\b');
check('escIcs trata ponto e vírgula', escIcs('a;b') === 'a\\;b');

// Sem áreas, o SUMMARY não traz parênteses vazios
const semArea = buildIcs({ name: 'x', now: new Date('2026-12-01T00:00:00Z'), rows: [{ id: '1', leader_name: 'Ana', leader_area: null, start_date: '2027-03-01', end_date: '2027-03-02', status: 'planejada', coverage: null }] });
check('SUMMARY sem área', semArea.includes('SUMMARY:Férias · Ana') && !semArea.includes('()'));
check('Prevista no DESCRIPTION', semArea.includes('Situação: Prevista'));

console.log(`\n${ok} ok, ${bad} falhas`);
process.exit(bad ? 1 : 0);
