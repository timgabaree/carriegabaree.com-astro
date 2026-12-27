import test from 'node:test';
import assert from 'node:assert/strict';
import pages from '../src/data/pages.json' with { type: 'json' };

test('archive structured data uses canonical page URLs without legacy HTML suffixes', () => {
  for (const {slug, schema} of pages) {
    assert.doesNotMatch(JSON.stringify(schema ?? []), /https:\/\/carriegabaree\.com\/[^"?#]*\.html(?=["?#])/i, slug);
  }
});
