// Run with Node. Exercise the same search functions and ordering as the atlas.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'app', file), 'utf8');
const source = read('atlas.js');
const raw = read('data/places.json');
const context = vm.compileFunction(source.slice(source.indexOf('const placeKey'), source.indexOf('function goDon'))
  + '\nreturn {indexPlaces,findPlaces,get names(){return placeNames},normalize:placeKey};', ['citiesData'])({features:[]});
const find = query => context.findPlaces(query.toLowerCase()).map(f => f.properties.title);
async function checkIndex() {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 0);
  try {
    const ready = context.indexPlaces(new Response(raw));
    assert.deepEqual(find('Шанхай'), [], 'Never expose a partial index');
    const catalog = await ready;
    assert.ok(ticks > 1, 'Return control to the UI during indexing');
    assert.equal(context.names.length, catalog.features.length);
    assert.deepEqual(catalog, JSON.parse(raw));
  } finally {
    clearInterval(timer);
  }
  await assert.rejects(context.indexPlaces(new Response(raw.slice(0, 200000))), SyntaxError);
  assert.equal(find('Москва')[0], 'Москва', 'A truncated reload must leave the complete index intact');
}
checkIndex().then(checkRanking);

function checkRanking() {
  for (const [q, target] of Object.entries({
    'Масква':'Москва', 'Моска':'Москва', 'Vjcrdf':'Москва', 'Новасибирск':'Новосибирск',
    'Байкалъ':'Озеро Байкал', 'Геленжик':'Геленджик', 'Краснадар':'Краснодар',
    'Санкт Питербург':'Санкт-Петербург'
  })) assert.equal(find(q)[0], target, q);
  const names = [...new Set(context.names.filter(s => s.length >= 5 && s.length <= 16))].slice(0,500);
  const times = [];
  let found = 0;
  names.forEach((s,i) => {
    const j = i * 17 % (s.length - 1);
    const change = ['я', '', 'ж'+s[j], s[j+1]+s[j]][i%4];
    const q = s.slice(0,j) + change + s.slice(j + (i%4 === 3 ? 2 : 1));
    const start = performance.now();
    const matches = find(q);
    times.push(performance.now()-start);
    if (matches.some(title => context.normalize(title) === s)) found++;
  });
  console.log('Top 5', found, '/ 500, p95 ms', times.sort((a,b)=>a-b)[474].toFixed(1));
  assert.ok(found >= 475);
}
