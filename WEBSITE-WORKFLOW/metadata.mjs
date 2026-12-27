import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'ultrahtml';
import { querySelectorAll as all } from 'ultrahtml/selector';

// Only check URLs belonging to this site. Keep external citations, media,
// fragment identifiers and contact preselection parameters intact.
function checkReferences(value, page, routes) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) checkReferences(child, page, routes);
    return;
  }
  if (typeof value !== 'string' || !/^(?:https?:\/\/|\/|\.\.?\/)|^[^\s?#]+\.html?(?:[?#]|$)/i.test(value)) return;
  const url = new URL(value, page);
  if (url.hostname.replace(/^www\./, '') !== new URL(page).hostname) return;
  const path = decodeURIComponent(url.pathname);
  assert.doesNotMatch(path, /\.html?\/?$/i, page + ' references legacy URL ' + value);
  if (/\.[^/]+$/.test(path)) return;
  const target = url.origin + url.pathname;
  assert(routes.has(target) || target === page, page + ' references noncanonical page ' + value);
}

// Read printed addresses separately from hrefs. Inline formatting can split a
// citation URL, while adjacent paragraphs must stay separate.
const boundaries = new Set('address article aside blockquote br div dd dt figcaption footer h1 h2 h3 h4 h5 h6 header li main nav p pre section table td th tr'.split(' '));
const omitted = new Set(['script', 'style', 'template', 'noscript', 'head']);

function printedText(node) {
  if (node.type === 2) return node.value;
  const name = node.name?.toLowerCase();
  if (omitted.has(name) || Object.hasOwn(node.attributes ?? {}, 'hidden')) return '';
  const text = (node.children ?? []).map(printedText).join('');
  return boundaries.has(name) ? ' ' + text + ' ' : text;
}

function legacyAddress(raw, page) {
  let url;
  try {
    url = new URL(raw, page);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(url.protocol) || url.hostname.replace(/^www\./, '') !== page.hostname) return false;
  return /\.html?\/?$/i.test(url.pathname.replace(/%2e/ig, '.'));
}

export function legacyLinks(doc, page) {
  const base = new URL(page);
  const body = all(doc, 'body')[0] ?? doc;
  const text = printedText(body).replace(/&(?:period|#46|#x2e);/gi, '.').replace(/&nbsp;/gi, ' ');
  const hits = [];
  for (const match of text.matchAll(/(?:^|[\s("'“‘<\[])([^\s<>"'“”‘’(\[]+)/gu)) {
    let value = match[1].replace(/[.,:;!?)\]}]+$/, '');
    if (!/\.html?|%2ehtml?/i.test(value)) continue;
    if (value.toLowerCase().replace(/^www\./, '').startsWith(base.hostname + '/')) value = 'https://' + value;
    if (/^(?:https?:\/\/|\/|\.{1,2}\/)/i.test(value) && legacyAddress(value, base)) hits.push('printed ' + value);
  }
  for (const link of all(body, 'a[href]')) {
    const href = link.attributes.href;
    if (legacyAddress(href, base)) hits.push('href ' + href);
  }
  return hits;
}

export function inspectMetadata(html, page, routes) {
  const doc = parse(html);
  const legacy = legacyLinks(doc, page);
  assert(!legacy.length, page + ' legacy internal addresses (' + legacy.length + ') ' + legacy.join(', '));
  const listed = routes.has(page);
  const canonical = all(doc, 'link[rel="canonical"]').map(n => n.attributes.href);
  const social = all(doc, 'meta[property="og:url"]').map(n => n.attributes.content);
  const excluded = all(doc, 'meta').filter(n => /^(robots|googlebot)$/i.test(n.attributes.name))
    .some(n => /\b(noindex|none)\b/i.test(n.attributes.content ?? ''));
  assert.equal(excluded, !listed, page + ' sitemap and robots directives disagree');
  if (listed || canonical.length) assert.deepEqual(canonical, [page], page + ' canonical');
  if (listed || social.length) assert.deepEqual(social, [page], page + ' og:url');
  const data = all(doc, 'script[type="application/ld+json"]').map(node => {
    let block;
    try {
      block = JSON.parse(node.children.map(n => n.value).join(''));
    } catch (cause) {
      throw new Error(page + ' invalid JSON-LD', { cause });
    }
    assert(block && typeof block === 'object' && Object.keys(block).length, page + ' empty JSON-LD');
    checkReferences(block, page, routes);
    return block;
  });
  if (listed) assert(data.length, page + ' missing JSON-LD');
  return { canonical, social, data };
}

export function sitemap(xml, origin) {
  assert(/<urlset\b[^>]*>[\s\S]*<\/urlset>\s*$/.test(xml), 'Expected sitemap URL set');
  const urls = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(m => m[1]);
  assert.equal(urls.length, [...xml.matchAll(/<url>/g)].length, 'Missing sitemap location');
  assert(urls.length && urls.length === new Set(urls).size, 'Empty sitemap or duplicate URLs');
  for (const url of urls) {
    const u = new URL(url);
    assert(u.origin === origin && url === origin + u.pathname && !/\.html?\/?$/i.test(u.pathname),
      'Noncanonical sitemap URL ' + url);
  }
  return new Set(urls);
}

async function liveText(url) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, url + ' must resolve without redirects');
  assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /\b(noindex|none)\b/i, url);
  return response.text();
}

export async function verifyMetadata(dir, domain, live = false) {
  const origin = 'https://' + domain;
  const read = file => readFileSync(join(dir, file), 'utf8');
  const routes = sitemap(read('sitemap.xml'), origin);
  if (live) assert.deepEqual(sitemap(await liveText(origin + '/sitemap.xml'), origin), routes);
  const seen = new Set();
  let blocks = 0;
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!file.endsWith('.html')) continue;
    const path = '/' + file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
    const page = origin + path;
    assert(!seen.has(page), 'Two files for ' + page);
    seen.add(page);
    const expected = inspectMetadata(read(file), page, routes);
    if (!routes.has(page)) continue;
    blocks += expected.data.length;
    if (live) {
      const actual = inspectMetadata(await liveText(page), page, routes);
      assert.deepEqual(actual, expected, 'Live metadata differs from build at ' + page);
    }
  }
  for (const url of routes) assert(seen.has(url), 'Missing built page ' + url);
  console.log('Metadata, printed URLs and links verified for', routes.size, 'sitemap pages,', blocks, 'JSON-LD blocks and',
    seen.size - routes.size, 'local excluded pages.', live ? 'Live comparison passed.' : 'Build passed.');
}

if (import.meta.main) {
  const [, , dir, domain, mode] = process.argv;
  assert(dir && domain && (!mode || mode === '--live'), 'Expected output directory, domain and optional --live');
  await verifyMetadata(dir, domain, mode === '--live');
}
