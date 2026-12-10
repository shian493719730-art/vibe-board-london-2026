import assert from 'node:assert/strict';
const origin = `http://127.0.0.1:${process.env.PORT || 3000}`;
const index = await fetch(origin);
assert.equal(index.status, 200);
assert.match(await index.text(), /<html lang="en"/);
const skills = await (await fetch(`${origin}/workspace-api/skills`)).json();
assert.ok(Array.isArray(skills.sources) && skills.sources.length > 0);
assert.ok(Array.isArray(skills.results) && skills.results.length > 0);
const models = await (await fetch(`${origin}/workspace-api/models`)).json();
assert.ok(Array.isArray(models.providers));
for (const [requestOrigin, expected] of [[origin, 401], ['https://unrelated.invalid', 403]]) {
  const response = await fetch(`${origin}/workspace-api/agent/run`, {
    method: 'POST', headers: { Origin: requestOrigin }, body: '{}',
  });
  assert.equal(response.status, expected);
}
console.log('Local canvas, catalog and authorization checks passed. No model generation was requested.');
