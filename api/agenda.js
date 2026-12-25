// Lê o calendário que a pessoa ligou ao robô. O navegador não consegue ler esses links direto, então esta função só busca e devolve.
// O link vem do aparelho a cada leitura: nada é guardado nem registrado aqui.
const PODE = h => h === 'calendar.google.com' || h === 'www.google.com' || h === 'icloud.com' || h.endsWith('.icloud.com') || h === 'outlook.live.com' || h === 'outlook.office365.com' || h === 'outlook.office.com';
const FICA = /^(BEGIN|END|UID|SUMMARY|LOCATION|DTSTART|DTEND|DURATION|RRULE|EXDATE|RDATE|RECURRENCE-ID|STATUS)\b/, MAX = 12e6;
const enxuga = txt => { // só o que o robô usa: sem descrição, convidados nem anexos
  const hoje = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10).replace(/-/g, ''), l = txt.replace(/\r?\n[ \t]/g, '').split(/\r?\n/), ev = []; let e = null, dentro = 0;
  for (const x of l) {
    if (x === 'BEGIN:VEVENT') { e = []; dentro = 0; continue; } if (!e) continue;
    if (x === 'END:VEVENT') { const t = e.join('\n'), fim = (/^DTEND[^:]*:(\d{8})/m.exec(t) || /^DTSTART[^:]*:(\d{8})/m.exec(t) || [])[1]; if (/^(RRULE|RDATE|RECURRENCE-ID|DURATION)/m.test(t) || !fim || fim >= hoje) ev.push(t.slice(0, 4000)); e = null; continue; }
    if (x.startsWith('BEGIN:')) { dentro++; continue; } if (x.startsWith('END:')) { dentro--; continue; } if (!dentro && FICA.test(x)) e.push(x.slice(0, 2000));
  }
  return ev;
};
// /api/agenda?teste=google ou ?teste=icloud: lê um calendário público de feriados, só para conferir se a leitura funciona
const TESTE = { google: 'https://calendar.google.com/calendar/ical/pt.brazilian%23holiday%40group.v.calendar.google.com/public/basic.ics', icloud: 'https://calendars.icloud.com/holidays/br_pt.ics' };
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store'); const nao = (n, erro) => res.status(n).json({ erro });
  const teste = req.method === 'GET' && TESTE[new URL(req.url, 'https://x').searchParams.get('teste')];
  if (req.method !== 'POST' && !teste) return nao(405, 'metodo'); const o = req.headers.origin; try { if (o && new URL(o).host !== req.headers.host) return nao(403, 'origem'); } catch { return nao(403, 'origem'); }
  let u; if (teste) u = new URL(teste); else try { const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; u = new URL(String(b.u).trim().replace(/^webcals?:/i, 'https:')); } catch { return nao(400, 'link'); }
  const corta = new AbortController(), fim = setTimeout(() => corta.abort(), 9000);
  try {
    for (let i = 0; ; i++) {
      if (u.protocol !== 'https:' || !PODE(u.hostname) || u.port || u.username) return nao(400, 'link');
      const r = await fetch(u, { redirect: 'manual', signal: corta.signal, headers: { accept: 'text/calendar, text/plain;q=.8', 'user-agent': 'Mozilla/5.0 (compatible; ADISON)' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location') && i < 4) { u = new URL(r.headers.get('location'), u); continue; }
      if (r.status === 404 || r.status === 403 || r.status === 401 || r.status === 410) return nao(404, 'fechado'); if (!r.ok) return nao(502, 'fora');
      const partes = []; let n = 0; for await (const p of r.body) { n += p.length; if (n > MAX) return nao(413, 'grande'); partes.push(p); }
      const txt = Buffer.concat(partes.map(p => Buffer.from(p))).toString('utf8'); if (!/BEGIN:VCALENDAR/.test(txt.slice(0, 2000))) return nao(415, 'outro');
      const ev = enxuga(txt); while (JSON.stringify(ev).length > 4e6) ev.splice(0, Math.ceil(ev.length / 8));
      return res.status(200).json({ nome: (/^X-WR-CALNAME[^:]*:(.*)$/m.exec(txt) || [])[1]?.trim().slice(0, 60) || '', ev });
    }
  } catch { return nao(504, 'fora'); } finally { clearTimeout(fim); }
};
