import { readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

// Step 07 only, after live content verification and IndexNow.
export async function submitSitemap(root, host, version, request = fetch, env = process.env) {
  const site = 'https://' + host;
  const feed = site + '/sitemap.xml';
  const live = await request(feed,{redirect:'error',signal:AbortSignal.timeout(20000)});
  assert.equal(live.status,200);
  const xml = readFileSync(join(root,'dist-production/sitemap.xml'),'utf8');
  assert.equal(await live.text(),xml,'Live sitemap differs from verified build');
  assert(version && xml.includes('<loc>'+site+'/</loc>'));
  const receipt = join(root,'.website-workflow-local','sitemaps-'+host+'.json');
  const state = existsSync(receipt) ? JSON.parse(readFileSync(receipt,'utf8')) : {};
  const sha = createHash('sha256').update(xml).digest('hex');
  const property = env.GSC_PROPERTY || 'sc-domain:'+host;
  assert([site+'/', 'sc-domain:'+host].includes(property),'Wrong Google property');
  const enc = encodeURIComponent;
  const pending = [];
  async function send(provider, enabled, endpoint, options) {
    const previous = state[provider];
    if (previous?.sha === sha && previous.version === version && previous.status === 'accepted') {
      console.log(provider,'already accepted this release');
      return;
    }
    let status = 'pending Chrome submission';
    if (enabled) {
      try {
        const response = await request(endpoint,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
        const ok = provider === 'Google' ? response.ok && !(await response.text()).trim()
          : response.status === 200 && (await response.json()).d === null;
        status = ok ? 'accepted' : 'check response HTTP '+response.status;
      } catch { status = 'unconfirmed, check console'; } // Never log request URLs or credentials.
    }
    state[provider] = {version, feed, sha, status, checkedAt:new Date().toISOString()};
    writeFileSync(receipt+'.tmp',JSON.stringify(state,null,2)+'\n');
    renameSync(receipt+'.tmp',receipt);
    console.log(provider,feed,status);
    if (status !== 'accepted') pending.push(provider);
  }
  await send('Google',env.GSC_ACCESS_TOKEN,
    'https://www.googleapis.com/webmasters/v3/sites/'+enc(property)+'/sitemaps/'+enc(feed),
    {method:'PUT',headers:{Authorization:'Bearer '+env.GSC_ACCESS_TOKEN}});
  await send('Bing',env.BING_WEBMASTER_API_KEY,
    'https://ssl.bing.com/webmaster/api.svc/json/SubmitFeed?apikey='+enc(env.BING_WEBMASTER_API_KEY || ''),
    {method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({siteUrl:site+'/',feedUrl:feed})});
  if (pending.length) console.warn('Search follow-up required in Chrome for '+pending.join(' and ')+'. Submit or resubmit '+feed+' and record confirmation separately. Indexing is unconfirmed.');
}
