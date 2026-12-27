import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimize} from 'svgo';
test('Astro SVG optimizer resolves child selectors and preserves visible content',()=>{
  const {data}=optimize('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><style>g > .mark {fill:red}</style><g><circle class="mark" cx="20" cy="20" r="10"/></g></svg>');
  assert.match(data,/fill(?:="|:)(red|#f00)"/);
  assert.match(data,/<circle/);
});
