// Gerador de calendário iCalendar (RFC 5545) para o feed de férias.
const STATUS = { planejada: 'Prevista', aprovada: 'Confirmada' };
const enc = new TextEncoder();

// Escapa texto conforme RFC 5545: \ ; , e quebras de linha
export function escIcs(s) {
  return String(s ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

// Quebra linhas com mais de 75 octetos; continuação começa com espaço
export function foldLine(line) {
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let chunk = '';
  let len = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (len + b > limit) { parts.push(chunk); chunk = ''; len = 0; }
    chunk += ch;
    len += b;
  }
  parts.push(chunk);
  return parts.join('\r\n ');
}

// 'AAAA-MM-DD' -> 'AAAAMMDD'
const ymd = (iso) => iso.replaceAll('-', '');

// DTEND de evento de dia inteiro é EXCLUSIVO: some 1 dia ao último dia de férias
export function nextDayISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

export function buildIcs({ name, rows, now = new Date() }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ferias DSI//PT-BR//',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escIcs(name)}`,
    'X-WR-TIMEZONE:America/Sao_Paulo',
  ];
  for (const r of rows) {
    const area = r.leader_area ? ` (${r.leader_area})` : '';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.id}@ferias-dsi`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(r.start_date)}`,
      `DTEND;VALUE=DATE:${ymd(nextDayISO(r.end_date))}`,
      `SUMMARY:${escIcs(`Férias · ${r.leader_name}${area}`)}`,
      `DESCRIPTION:${escIcs(`Situação: ${STATUS[r.status] || r.status}\nCobertura: ${r.coverage || '—'}`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
