// Avisos do ADISON no celular. O celular se inscreve aqui, e duas vezes por dia (vercel.json) esta função dá um toque nele.
// O toque vai vazio: a frase é escolhida no próprio aparelho, pelo sw.js. Aqui não passa nome, conversa nem memória.
// Tudo mora num arquivo só, no armazenamento privado do projeto: o par de chaves, criado sozinho na primeira vez, e os aparelhos.
const crypto = require('crypto');
const ARQ = 'avisos.json', LIMITE = 8, SITE = 'https://ellirobot.vercel.app';
const PODE = h => h === 'web.push.apple.com' || h.endsWith('.push.apple.com') || h === 'fcm.googleapis.com' || h === 'updates.push.services.mozilla.com' || h.endsWith('.notify.windows.com');
const HORAS = { meio: [15, 16, 17], noite: [22, 23] }; // em UTC: perto de 12h30 e de 19h no Brasil
let cofre = () => import('@vercel/blob');
const temCofre = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

const b64 = b => Buffer.from(b).toString('base64url');
const novasChaves = () => { const k = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }); return { pub: b64(Buffer.concat([Buffer.from([4]), Buffer.from(k.x, 'base64url'), Buffer.from(k.y, 'base64url')])), jwk: k }; };
const cracha = (chaves, origem) => { // prova para a Apple ou o Google que o aviso saiu daqui
  const t = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({ aud: origem, exp: Math.floor(Date.now() / 1000) + 6 * 3600, sub: SITE }));
  return t + '.' + b64(crypto.sign('sha256', Buffer.from(t), { key: crypto.createPrivateKey({ key: chaves.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }));
};
async function le() {
  const { get } = await cofre(), r = await get(ARQ, { access: 'private', useCache: false }); if (!r || !r.stream) return { d: null };
  return { d: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
}
async function muda(fn) { // lê, muda e grava; se outro aparelho gravou no meio, tenta de novo
  const { put } = await cofre();
  for (let i = 0; ; i++) {
    const { d, etag } = await le(), n = d || { chaves: novasChaves(), quem: [], foi: {} }, r = fn(n); if (r === false && d) return n;
    try { await put(ARQ, JSON.stringify(n), { access: 'private', contentType: 'application/json', addRandomSuffix: false, ...(etag ? { allowOverwrite: true, ifMatch: etag } : { allowOverwrite: false }) }); return n; }
    catch (e) { if (i >= 3) throw e; await new Promise(ok => setTimeout(ok, 150 * (i + 1))); }
  }
}
async function toca(chaves, end) {
  const u = new URL(end), c = new AbortController(), f = setTimeout(() => c.abort(), 9000);
  try { const r = await fetch(u, { method: 'POST', redirect: 'error', signal: c.signal, headers: { Authorization: `vapid t=${cracha(chaves, u.origin)}, k=${chaves.pub}`, TTL: '10800', Urgency: 'normal' } }); return r.status; } catch { return 0; } finally { clearTimeout(f); }
}
const endereco = x => { try { const u = new URL(x); return typeof x === 'string' && x.length < 1200 && u.protocol === 'https:' && !u.port && !u.username && PODE(u.hostname) ? u.href : ''; } catch { return ''; } };

module.exports = async (req, res) => {
  const diz = (s, o) => { res.setHeader('Cache-Control', 'no-store'); return res.status(s).json(o); };
  if (!temCofre()) return diz(200, { ok: false, motivo: 'semcofre' });
  try {
    if (req.method === 'GET') {
      const h = String(req.query?.hora || ''); if (!h) { const { d } = await le(); return diz(200, { ok: true, chave: (d || await muda(() => {})).chaves.pub }); }
      if (!HORAS[h] || !HORAS[h].includes(new Date().getUTCHours())) return diz(200, { ok: true, foi: 0 });
      const dia = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10); let vez = false; // uma vez por dia em cada horário, mesmo que chamem de novo
      const d = await muda(n => { vez = n.foi[h] !== dia; if (!vez) return false; n.foi[h] = dia; }); if (!vez) return diz(200, { ok: true, foi: 0 });
      const alvo = d.quem.filter(q => h === 'noite' || q.vezes === 2), st = await Promise.all(alvo.map(q => toca(d.chaves, q.end))), fora = alvo.filter((q, i) => st[i] === 404 || st[i] === 410).map(q => q.end);
      if (fora.length) await muda(n => { n.quem = n.quem.filter(q => !fora.includes(q.end)); });
      return diz(200, { ok: true, foi: st.filter(s => s >= 200 && s < 300).length });
    }
    if (req.method !== 'POST') return diz(405, { ok: false });
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}, end = endereco(b.end); if (!end) return diz(400, { ok: false, motivo: 'endereco' });
    if (b.acao === 'entra') { const vezes = b.vezes === 2 ? 2 : 1; await muda(n => { const q = n.quem.find(q => q.end === end); if (q) { if (q.vezes === vezes) return false; q.vezes = vezes; } else n.quem = [...n.quem, { end, vezes }].slice(-LIMITE); }); return diz(200, { ok: true }); }
    if (b.acao === 'sai') { await muda(n => { const m = n.quem.length; n.quem = n.quem.filter(q => q.end !== end); return m !== n.quem.length; }); return diz(200, { ok: true }); }
    if (b.acao === 'agora') {
      let pode = false; const d = await muda(n => { const q = n.quem.find(q => q.end === end); pode = !!q && Date.now() - (q.teste || 0) > 15000; if (!pode) return false; q.teste = Date.now(); });
      if (!pode) return diz(429, { ok: false, motivo: 'espera' }); const s = await toca(d.chaves, end); return diz(200, { ok: s >= 200 && s < 300, motivo: 'st' + s });
    }
    return diz(400, { ok: false });
  } catch (e) { console.error('avisos', e?.name, e?.message); return diz(500, { ok: false, motivo: 'erro' }); }
};
module.exports.teste = { cofre: f => { cofre = f; }, cracha, novasChaves, endereco };
