// Run with Node. Exercise the same search functions and ordering as the atlas.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'app', file), 'utf8');
const source = read('atlas.js');
const context = vm.compileFunction(source.slice(source.indexOf('const placeKey'), source.indexOf('function goDon'))
  + '\nindexPlaces(citiesData.features); return {findPlaces,names:placeNames,normalize:placeKey};', ['citiesData'])(JSON.parse(read('data/places.json')));
const find = query => context.findPlaces(query.toLowerCase()).map(f => f.properties.title);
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
