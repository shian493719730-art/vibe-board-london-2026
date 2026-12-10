// Results apply only to the same endpoint and credential; a fork starts unverified.
export const protocolName = kind => kind === 'anthropic' ? 'anthropic' : kind === 'responses' ? 'responses' : 'chat';
export async function verificationScopes(keys, scopes = {}) {
  const out = {};
  await Promise.all(Object.entries(keys).map(async ([id, key]) => {
    if (!key || !scopes[id]) return;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
    out[id] = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('') === scopes[id];
  }));
  return out;
}
export function attachVerification(providers, audit, matches = {}) {
  return providers.map(p => {
    const saved = audit.connections[p.id];
    const scoped = matches[p.id] && saved?.base.replace(/\/$/, '') === p.base.replace(/\/$/, '');
    return {...p, models: p.models.map(m => {
      const results = scoped ? saved.models[m.id] || {} : {};
      const protocol = protocolName(p.kind), result = results[protocol];
      return {...m, verification: {state: !result ? 'unverified' : result.state === 'passed' ? 'passed' : 'failed', protocol, checkedAt: result?.checkedAt || null, results}};
    })};
  });
}
