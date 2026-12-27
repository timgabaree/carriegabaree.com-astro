import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectMetadata, sitemap } from '../WEBSITE-WORKFLOW/metadata.mjs';

const origin = 'https://example.com';
const page = origin + '/about';
const routes = new Set([page, origin + '/contact']);
const tags = '<link rel="canonical" href="' + page + '"><meta property="og:url" content="' + page + '">';
const script = value => '<script type="application/ld+json">' + value + '</script>';
const schema = url => script(JSON.stringify({ '@graph': [{ item: { '@id': url } }] }));
const check = html => inspectMetadata(html, page, routes);

test('nested URLs respect canonical paths even with queries and fragments', () => {
  for (const url of [page + '.html#id', '/contact.html?a=b', 'about.html', '/about/', 'http://example.com/about',
    'https://www.example.com/about', '/missing']) {
    assert.throws(() => check(tags + schema(url)), /references/);
  }
});

test('allow external archive records, files, fragments and contact parameters', () => {
  for (const url of ['https://archive.example.org/item.html', '/document.pdf', '/image.webp',
    page + '#author', '/contact?topic=work']) check(tags + schema(url));
});

test('require a single canonical and og:url, valid data and an indexable page', () => {
  const valid = tags + schema(page);
  for (const html of [tags, tags + script('{'), tags + valid, valid.replace(page, page + '.html'),
    valid.replace('og:url', 'other'), valid + '<meta name="robots" content="noindex">']) {
    assert.throws(() => check(html));
  }
});

test('unlisted pages must opt out and still use clean schema links', () => {
  const inspect = html => inspectMetadata(html, page, new Set());
  const excluded = '<meta name="robots" content="noindex">';
  inspect(excluded + schema(page));
  assert.throws(() => inspect(tags));
  assert.throws(() => inspect(excluded + schema(page + '.html')));
});

test('reject missing, duplicate and noncanonical sitemap entries', () => {
  const entry = '<url><loc>' + page + '</loc></url>';
  const read = body => sitemap('<urlset>' + body + '</urlset>', origin);
  assert(read(entry).has(page));
  for (const body of ['', '<url></url>', entry + entry, entry.replace(page, page + '.html')]) {
    assert.throws(() => read(body));
  }
});

test('scan printed URLs even when the clickable destination is clean', () => {
  const html = tags + schema(page);
  for (const url of [page + '.html.', 'http://www.example.com/about.HTM#note', '/about.html?a=1',
    'example.com/about.html', page + '<wbr>.html', '/about%2Ehtml', '//example.com/about.html']) {
    assert.throws(() => check(html + '<body><p>See (<a href="/about">' + url + '</a>).</p></body>'), /printed/);
  }
  assert.throws(() => check(html + '<body><a href="about.html">About</a></body>'), /href about.html/);
});

test('ignore external citations, hidden examples, script content and suffixes outside the path', () => {
  check(tags + schema(page) + '<body><p>https://other.org/about.html /file.pdf /about.html.pdf /contact?q=x.html</p>' +
    '<script>"/bad.html"</script><p hidden>/old.html</p><!-- /old.html -->' +
    '<a href="https://other.org/about.html">External</a><p>/about</p><p>.html</p></body>');
});
