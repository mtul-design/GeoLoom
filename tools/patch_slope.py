"""Adapt GeoLoom's shared framebuffer renderer, after all other 5.15.0 patches."""
from pathlib import Path


def patch_slope(path):
    data = path.read_bytes().replace(b'\r\n', b'\n')

    def replace(old, new, count=1):
        nonlocal data
        if data.count(old.encode()) != count:
            raise ValueError(f'Unexpected MapLibre build at {old}')
        data = data.replace(old.encode(), new.encode())

    replace('return Ie(e,o);})(),this._source.hasTile',
            'return Ie(e,o);})(),this._source.geoLoomPrioritize?.(a),this._source.hasTile')
    replace('destruct(){this.pool.destruct();this._rttFbo', '''setDetail(active){
 if(active===!!this.detailFbo)return;
 const pool=this.pool;
 if(active){
  // Three color textures and one shared depth/stencil cost 16 ordinary slots.
  pool._size=32;
  pool._recentlyUsed=pool._recentlyUsed.filter(id=>id<32);
  for(const slot of pool._objects.splice(32))slot.texture.destroy();
  const c=this.painter.context,size=2*this._rttSize;
  this.detailPool??=new as(c,3,size);
  this.detailFbo=c.createFramebuffer(size,size,true,true);
  this.detailFbo.depthAttachment.set(c.createRenderbuffer(c.gl.DEPTH_STENCIL,size,size));
 }else{
  this.detailFbo.destroy();this.detailFbo=null;
  this.detailPool.destruct();
  this.detailPool._objects.length=this.detailPool._recentlyUsed.length=0;
  pool._size=48;
 }
}
destruct(){this.setDetail(false);this.pool.destruct();this._rttFbo''')
    replace('getTexture(e){return this.pool.getObjectForId(e.rtt[this._stacks.length-1].id).texture}',
            'getTexture(e){const slot=e.rtt[this._stacks.length-1];return (slot.detail?this.detailPool:this.pool).getObjectForId(slot.id).texture}')
    replace('if(this.pool.isFull()){Ur(', 'if(pool.isFull()){Ur(')
    replace('this._rttTiles=[];this.pool.freeAllObjects();',
            'this._rttTiles=[];this.pool.freeAllObjects();this.detailPool?.freeAllObjects();', 2)
    replace('const stack=this._stacks.length-1,layers=this._stacks[stack]||[];', '''const stack=this._stacks.length-1,layers=this._stacks[stack]||[];
  const selected=this.terrain.geoSelectRtt?.(this,layers);
  if(this._renderableTiles.length>32)this.setDetail(false);
  else if(selected?.size)this.setDetail(true);
  for(const p of [this.pool,this.detailPool]){
   if(!p||!p._objects.length)continue;
   const keep=new Set();
   for(const tile of this._renderableTiles){
    const slot=tile.rtt[stack];
    if(slot&&slot.detail===(p===this.detailPool)&&slot.detail===!!selected?.has(tile.tileID.key)&&p._objects[slot.id]?.stamp===slot.stamp)
     keep.add(slot.id);
   }
   if(keep.size&&keep.size<p._recentlyUsed.length)
    p._recentlyUsed.sort((a,b)=>Number(keep.has(a))-Number(keep.has(b)));
  }''')
    replace('for(const tile of this._renderableTiles){\n   if(pool.isFull())', '''for(const tile of this._renderableTiles){
   const detail=!!selected?.has(tile.tileID.key),pool=detail?this.detailPool:this.pool;
   if(pool.isFull())''')
    replace('if(tile.rtt[stack]){const c=this.pool.getObjectForId(tile.rtt[stack].id);if(c.stamp',
            'if(tile.rtt[stack]?.detail===detail){const c=pool.getObjectForId(tile.rtt[stack].id);if(c?.stamp')
    for method, count in [('useObject(obj)',2), ('stampObject(obj)',2), ('getOrCreateFreeObject()',1)]:
        replace('this.pool.'+method,'pool.'+method,count)
    replace('tile.rtt[stack]={id:obj.id,stamp:obj.stamp}', 'tile.rtt[stack]={id:obj.id,stamp:obj.stamp,detail}',2)
    replace('o.context.bindFramebuffer.set(this._rttFbo.framebuffer)',
            'o.context.bindFramebuffer.set((detail?this.detailFbo:this._rttFbo).framebuffer)')
    replace('[0,0,this._rttSize,this._rttSize]', '[0,0,pool._tileSize,pool._tileSize]')
    path.write_bytes(data)


if __name__ == '__main__':
    patch_slope(Path(__file__).resolve().parents[1] / 'app/vendor/maplibre-gl.js')
