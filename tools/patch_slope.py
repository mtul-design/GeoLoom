"""Reproducible hooks for MapLibre GL JS 5.15.0 (after patch_globe)."""
from pathlib import Path


def patch_slope(path):
    data = path.read_bytes()
    # Pass the current quadtree node without constructing a second hierarchy.
    replacements = [
        # Hidden draped layers can share a source with visible symbols.
        # Their coordinates are never stamped by renderLayer, so including
        # them invalidates every terrain texture on every frame.
        ('this._coordsAscendingStr={};for(const t of e._order)',
         'this._coordsAscendingStr={};for(const t of this._renderableLayerIds)'),
        # Rank before the engine's own image-request throttle.
        ('calculateTileZoom:this._source.calculateTileZoom}),this._source.hasTile',
         'calculateTileZoom:this._source.calculateTileZoom}),this._source.geoLoomPrioritize?.(a),this._source.hasTile'),
        ('i.tileSize),C,g,v,e.fov)),I=', 'i.tileSize),C,g,v,e.fov,T)),I='),
        (',this.pool=new as(e.context,30,t.tileManager.tileSize*t.qualityFactor);',
         ';const size=t.tileManager.tileSize*t.qualityFactor;'
         'this.selectRtt=t.tileManager.getSource().geoLoomSelectRtt;'
         'this.pool=new as(e.context,30,size);'
         'if(this.selectRtt)this.detailPool=new as(e.context,2,size*2);'),
        ('destruct(){this.pool.destruct();}getTexture(e){return this.pool.getObjectForId(e.rtt[this._stacks.length-1].id).texture}',
         'destruct(){this.pool.destruct();this.detailPool?.destruct()}'
         'getTexture(e){const slot=e.rtt[this._stacks.length-1];'
         'return (slot.detail?this.detailPool:this.pool).getObjectForId(slot.id).texture}'),
        ('for(const r of this._renderableTiles){if(this.pool.isFull()',
         'const selected=this.selectRtt?.(this,i);'
         'for(const r of this._renderableTiles){'
         'const detail=!!selected?.has(r.tileID.key),pool=detail?this.detailPool:this.pool;'
         'if(pool.isFull()'),
        ('this.pool.freeAllObjects()', 'this.pool.freeAllObjects(),this.detailPool?.freeAllObjects()'),
        ('this._rttTiles.push(r),r.rtt[e]){const t=this.pool.getObjectForId(r.rtt[e].id);if(t.stamp',
         'this._rttTiles.push(r),r.rtt[e]&&r.rtt[e].detail===detail){const t=pool.getObjectForId(r.rtt[e].id);if(t?.stamp'),
        ('this.pool.useObject(t);continue}}const s=this.pool.getOrCreateFreeObject();'
         'this.pool.useObject(s),this.pool.stampObject(s),r.rtt[e]={id:s.id,stamp:s.stamp}',
         'pool.useObject(t);continue}}const s=pool.getOrCreateFreeObject();'
         'pool.useObject(s),pool.stampObject(s),r.rtt[e]={id:s.id,stamp:s.stamp,detail}'),
    ]
    for old, new in replacements:
        expected = 2 if old == 'this.pool.freeAllObjects()' else 1
        if data.count(old.encode()) != expected:
            raise ValueError(f'Unexpected MapLibre build at {old}')
        data = data.replace(old.encode(), new.encode())
    path.write_bytes(data)


if __name__ == '__main__':
    patch_slope(Path(__file__).resolve().parents[1] / 'app/vendor/maplibre-gl.js')
