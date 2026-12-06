// Browser side of the control-center AI: status check, command -> plan, and work-item briefings.
export async function aiStatus() {
  try {
    const r = await fetch('/api/ai', { cache: 'no-store' }); if (!r.ok) return { live: false };
    const j = await r.json(); const p = j.providers || {};
    return { live: Boolean(p.gemini || p.openrouter), label: p.gemini ? 'Gemini' : p.openrouter ? 'OpenRouter' : null };
  } catch { return { live: false }; }
}
async function post(body) {
  const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch { /* not JSON */ }
  if (!r.ok || !j.ok) { const e = new Error(j.reason || `http_${r.status}`); e.reason = j.reason || `http_${r.status}`; throw e; }
  return j;
}
export const aiPlan = (command, sample, options) => post({ task: 'plan', command, sample, options });
export const aiBrief = (item) => post({ task: 'brief', item });
