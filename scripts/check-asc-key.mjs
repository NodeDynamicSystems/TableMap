// Tests the App Store Connect API key against Apple and explains any problem.
// Prints no secret values.
import { readFileSync } from 'node:fs';
import { sign } from 'node:crypto';
const id = (process.env.ASC_KEY_ID || '').trim(), iss = (process.env.ASC_ISSUER_ID || '').trim();
const pem = readFileSync(process.env.ASC_KEY_PATH, 'utf8');
const bad = [];
if (!/^[A-Z0-9]{10}$/.test(id)) bad.push(`ASC_KEY_ID should be 10 capital letters and digits (it has ${id.length} characters${/\s/.test(process.env.ASC_KEY_ID||'')?', including spaces':''}).`);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(iss)) bad.push(`ASC_ISSUER_ID should look like 99843a50-1b43-4f7c-9ca6-717b0fa99b19 (it has ${iss.length} characters).`);
if (!pem.includes('-----BEGIN PRIVATE KEY-----') || !pem.includes('-----END PRIVATE KEY-----')) bad.push('ASC_KEY_P8 must include the -----BEGIN PRIVATE KEY----- and -----END PRIVATE KEY----- lines.');
if (bad.length) { for (const b of bad) console.log('::error::' + b); process.exit(1); }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const data = b64({ alg: 'ES256', kid: id, typ: 'JWT' }) + '.' + b64({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' });
let sig;
try { sig = sign('sha256', Buffer.from(data), { key: pem, dsaEncoding: 'ieee-p1363' }).toString('base64url'); }
catch (e) { console.log('::error::ASC_KEY_P8 could not be read as a private key. Paste the whole .p8 file again, exactly as it is.'); process.exit(1); }
const r = await fetch('https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=com.nodedynamicsystems.tablemap&fields[apps]=name,bundleId', { headers: { Authorization: 'Bearer ' + data + '.' + sig } });
const body = await r.text();
console.log('Apple answered HTTP ' + r.status);
if (r.status === 401) { console.log('::error::Apple rejected the key. The Key ID, Issuer ID and .p8 file must all belong to the same active Team Key (not an Individual Key). Check none of them is from a revoked key.'); console.log(body.slice(0, 400)); process.exit(1); }
if (r.status === 403) { console.log('::error::The key works but lacks permission. Make a Team Key with the Admin role.'); console.log(body.slice(0, 400)); process.exit(1); }
if (!r.ok) { console.log(body.slice(0, 400)); process.exit(1); }
const apps = JSON.parse(body).data || [];
if (!apps.length) { console.log('::error::The key works, but App Store Connect has no app with bundle ID com.nodedynamicsystems.tablemap yet. Create it under Apps > +.'); process.exit(1); }
console.log('Key OK. Found the app: ' + apps[0].attributes.name);
