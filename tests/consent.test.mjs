import test from 'node:test';import assert from 'node:assert/strict';
import {modelConsent,grantModelConsent,revokeModelConsent} from '../src/consent.js';
test('model consent survives token refresh, expires and is durably revoked',async()=>{
 const original=globalThis.fetch;let row=null;const env={SUPABASE_URL:'https://example.test',SUPABASE_PUBLISHABLE_KEY:'fictional-public'};
 globalThis.fetch=async(url,opts={})=>{assert.match(opts.headers.Authorization,/Bearer (session-one|session-two)/);if(opts.method==='POST'){row=JSON.parse(opts.body);return new Response(JSON.stringify([row]));}if(opts.method==='DELETE'){row=null;return new Response(null,{status:204});}return new Response(JSON.stringify(row?[row]:[]));};
 try{assert.equal(await modelConsent(env,'session-one'),null);const grant=await grantModelConsent(env,'session-one','owner');assert.equal(grant.token,'cloud:owner');assert.ok(await modelConsent(env,'session-two'));row.expires_at='2020-01-01T00:00:00Z';assert.equal(await modelConsent(env,'session-two'),null);await grantModelConsent(env,'session-two','owner');await revokeModelConsent(env,'session-two','owner');assert.equal(await modelConsent(env,'session-two'),null);}finally{globalThis.fetch=original;}
});
