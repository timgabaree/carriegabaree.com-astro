// Use only public sitemap pages from a fresh Astro build. Never read form data.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import assert from 'node:assert/strict';
import { parse } from 'ultrahtml';
import { querySelector as one } from 'ultrahtml/selector';
import { decodeHTML } from 'entities';
import { archive } from './archive-sources.mjs';

if (process.env.ARCHIVE_PREVIEW === '1') process.exit(0);
const production = process.env.PUBLIC_SITE_ENV === 'production';
const root = production ? 'dist-production' : 'dist';
const read = path => readFileSync(root + path, 'utf8');
function save(path, value) {
  mkdirSync(dirname(root + path), { recursive: true });
  writeFileSync(root + path, value);
}
const catalog = JSON.parse(read('/agent-catalog.json'));
const { origin } = catalog;
const items = [...catalog.items, ...(catalog.records || [])];
// Keep curated image entries and modification dates. Never invent a lastmod.
let xml = read('/sitemap.xml');
if (production) {
  const published = new Set();
  for (const file of readdirSync(root,{recursive:true}).filter(f => f.endsWith('.html'))) {
    const doc = parse(read('/'+file));
    const robots = one(doc,'meta[name="robots"]')?.attributes.content || '';
    if (/noindex/i.test(robots)) continue;
    const canonical = origin + (file === 'index.html' ? '/' : '/' + file.slice(0,-5));
    assert.equal(one(doc,'link[rel="canonical"]')?.attributes.href,canonical,file);
    published.add(canonical);
    if (!xml.includes('<loc>'+canonical+'</loc>')) {
      assert(/\bindex\b/i.test(robots),'Confirm index permission: '+file);
      xml = xml.replace('</urlset>', '<url><loc>'+canonical+'</loc></url>\n</urlset>');
      console.log('Added sitemap entry',canonical);
    }
  }
  xml = xml.replace(/<url>[\s\S]*?<\/url>/g, entry => {
    const href = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
    assert(href?.startsWith(origin+'/'),'Invalid sitemap entry');
    if (published.has(href)) return entry;
    console.log('Removed stale sitemap entry',href);
    return '';
  });
  save('/sitemap.xml',xml);
}
assert(xml.includes('<loc>'+origin+'/</loc>'));

const urls = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
for (const item of items) assert(urls.has(item.url), 'Missing from sitemap: ' + item.url);
const pages = [];
const skip = new Set('style script template noscript svg form button input textarea select'.split(' '));
const blocks = new Set('main section article header footer aside div p li ul ol h1 h2 h3 h4 h5 h6 br tr dt dd summary blockquote address'.split(' '));
function visible(node, links, url) {
  if (node.type === 2) return decodeHTML(node.value).replace(/\s+/g, ' ');
  const { name, attributes: a = {} } = node;
  if (skip.has(name) || 'hidden' in a || a['aria-hidden'] === 'true') return '';
  const text = (node.children || []).map(child => visible(child, links, url)).join('');
  if (name === 'a' && a.href && !a.href.startsWith('#')) {
    const href = new URL(decodeHTML(a.href), url);
    if (['http:', 'https:'].includes(href.protocol) && !href.password && !href.username)
      links.set(href.href, text.trim().replace(/\s+/g, ' '));
  }
  if (name === 'a') return ' '+text+' ';
  if (name === 'img') return a.alt ? ' ' + decodeHTML(a.alt) + ' ' : '';
  if (name === 'td' || name === 'th') return text + ' ';
  return blocks.has(name) ? '\n' + text + '\n' : text;
}
for (const url of urls) {
  const { pathname } = new URL(url);
  assert.equal(url, origin + pathname);
  assert(/^\/[\w/-]*$/.test(pathname) && !/^\/(404|thank-you|private|draft|admin|api)(\/|$)/.test(pathname), url);
  const key = pathname === '/' ? '/home' : pathname;
  const file = (pathname === '/' ? '/index' : pathname) + '.html';
  let html = read(file);
  const doc = parse(html);
  assert.equal(one(doc, 'link[rel="canonical"]')?.attributes.href, url, file);
  if (production) assert(!/noindex/i.test(one(doc,'meta[name="robots"]')?.attributes.content || ''), file);
  const main = one(doc, 'main');
  assert(main && !html.includes('data-source-formats'), file);
  const links = new Map();
  const body = visible(main, links, url).replace(/[ \t]+/g,' ').replace(/[ \t]*\n[\s]*/g, '\n').trim();
  assert(body.length > 20, 'Empty page: ' + file);
  const title = visible(one(doc,'title'), links, url).trim();
  const text = '/text' + key + '.txt';
  const json = '/sources' + key + '.json';
  const page = { title, url, text: origin + text, source: origin + json };
  const record = items.find(x => [x.url,x.interviewUrl,x.citationUrl,x.sourceUrl].includes(url));
  const data = { ...page, description: decodeHTML(one(doc,'meta[name="description"]')?.attributes.content || ''), record };
  html = archive(html, data, read, save, origin);
  const references = Array.from(links, ([href,label]) => (label ? label + ' — ' : '') + href);
  save(text, [title,url,page.source,'',body,'',...references].join('\n') + '\n');
  save(json, JSON.stringify(data,null,2) + '\n');
  const formats = '<small data-source-formats><a href="' + text + '">Plain text</a> · <a href="' + json + '">Page data (JSON)</a></small>';
  html = html.replace('</head>', '<link rel="alternate" type="text/plain" href="' + text + '"><link rel="alternate" type="application/json" href="' + json + '"></head>');
  // Use the shared footer slot, never an article's own footer.
  const slot = /<span\b[^>]*\bdata-format-slot\b[^>]*><\/span>/;
  assert(html.search(slot) > html.lastIndexOf('</main>'), file);
  html = html.replace(slot, () => formats);
  assert(one(parse(html), 'footer [data-source-formats]'), file);
  assert(html.includes(formats) && html.includes('type="text/plain" href="' + text + '"'), file);
  save(file, html);
  pages.push(page);
}
if (production) {
  for (const file of readdirSync(root,{recursive:true}).filter(f => f.endsWith('.html'))) {
    if (urls.has(origin + (file === 'index.html' ? '/' : '/' + file.slice(0,-5)))) continue;
    assert(/noindex/i.test(one(parse(read('/'+file)),'meta[name="robots"]')?.attributes.content || ''), 'Review sitemap omission: '+file);
  }
}
assert.equal(new Set(pages.map(p => p.text)).size,pages.length);
save('/sources/index.json', JSON.stringify(pages,null,2)+'\n');
save('/text/index.txt', pages.map(p => [p.title,p.url,p.text,p.source].join('\n')).join('\n\n')+'\n');
console.log('Verified text and JSON for',pages.length,'public pages and', items.length,'catalog entries.');
