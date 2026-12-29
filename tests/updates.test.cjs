const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../app/update.js'),'utf8');
const sandbox={window:{}};
vm.runInNewContext(source,sandbox);
const {compareVersions,parseRelease}=sandbox;
test('release ordering distinguishes stable, RC and build metadata',()=>{
 for(const [a,b] of [['1.0.8','1.0.8-rc.2'],['1.0.8-rc.10','1.0.8-rc.2'],['1.0.8-rc.1','v1.0.7']]){
  assert.equal(compareVersions(a,b),1);
  assert.equal(compareVersions(b,a),-1);
 }
 assert.equal(compareVersions('1.0.8+test','v1.0.8'),0);
});
test('only an exact official asset pair enables installation',()=>{
 const asset=ext=>{
  const name='GeoLoom-Setup-1.0.8.'+ext;
  return {name,browser_download_url:'https://github.com/mtul-design/GeoLoom/releases/download/v1.0.8/'+name}
 };
 const rel={tag_name:'v1.0.8',assets:[asset('exe'),asset('sha256')],html_url:'https://example.org'};
 assert.ok(parseRelease(rel).installer&&parseRelease(rel).checksum);
 assert.equal(parseRelease(rel).html_url,'https://github.com/mtul-design/GeoLoom/releases/tag/v1.0.8');
 assert.throws(()=>parseRelease({...rel,draft:true}));
 assert.throws(()=>parseRelease({...rel,prerelease:true}));
 assert.throws(()=>parseRelease({...rel,tag_name:'release'}));
 rel.assets[0].browser_download_url=rel.assets[0].browser_download_url.replace('v1.0.8','v1.0.7');
 assert.equal(parseRelease(rel).installer,null);
 rel.assets[1].browser_download_url='https://example.org/';
 assert.equal(parseRelease(rel).checksum,null);
});
