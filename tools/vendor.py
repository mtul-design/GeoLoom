"""Rebuild MapLibre 5.15.0. --local reads only the installed bundle, without network."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import tarfile
import urllib.request

OUT = Path(__file__).resolve().parents[1] / "app/vendor"
JS = "maplibre-gl.js"
VERSION = "5.15.0"
# LF hashes. Clean JS reconstructed by undoing the 16 pinned GeoLoom substitutions.
UPSTREAM = "29f5c00792a339ae89dc3e10271c3ccd8ae6ec9be9440f3e2e401686b8ca7e5d"
GLOBE = "76270f1112e95cfb26aa3f77c0fdb173749e2b6f25011721f72036b899883771"

# GeoLoom keeps the globe beyond the upstream z12 cutoff. Preserve double
# precision for frustum culling and move the globe camera above the DEM.
GLOBE_PATCH = [
  # Bound terrain render targets even with 512px DEM providers.
  (b'this.qualityFactor=2,this.meshSize=128',b'this.qualityFactor=(t._source.geoLoomRttSize||512)/this.tileManager.tileSize,this.meshSize=128'),
  # Beyond the Mercator tile limit, fade the stretched edge into a
  # schematic polar cap. Apply the same blend on draped terrain.
  (b'in vec2 v_pos0;in vec2 v_pos1;',b'in vec2 v_pos0;in vec2 v_pos1;in highp float v_pole;'),
  (b'out vec2 v_pos0;out vec2 v_pos1;void main() {',b'out vec2 v_pos0;out vec2 v_pos1;out highp float v_pole;void main() {v_pole=abs(a_pos.y)>32000.0?sign(a_pos.y):0.0;'),
  (b'color.a*=u_opacity;vec3 rgb=color.rgb;',b'color.a*=u_opacity;vec3 rgb=mix(color.rgb,v_pole<0.0?vec3(0.065,0.135,0.23):vec3(0.89,0.93,0.96),smoothstep(0.0,0.22,abs(v_pole)));'),
  (b'if (!u_is_globe_mode && v_fog_depth',b'if(u_is_globe_mode){float cap=max(-v_texture_pos.y/4.0,(v_texture_pos.y-1.0)/3.0);surface_color.rgb=mix(surface_color.rgb,v_texture_pos.y<0.0?vec3(0.065,0.135,0.23):vec3(0.89,0.93,0.96),smoothstep(0.0,0.22,cap));}if (!u_is_globe_mode && v_fog_depth'),
  # Use an infinite perspective far plane for the globe depth pass and
  # all three terrain passes. Derive Z from W after the large translation
  # to avoid independent float32 cancellation in the two matrix rows.
  (b'this._helper._nearZ=.5,this._helper._farZ=this.cameraToCenterDistance+2*e',b'this._helper._nearZ=8,this._helper._farZ=this.cameraToCenterDistance+2*e'),
  (b'if (u_projection_transition > 0.999) {return globePosition;}vec4 fallbackPosition=',b'globePosition.z=globePosition.w-16.0;if (u_projection_transition > 0.999) {return globePosition;}vec4 fallbackPosition='),
  # Visible-side 2D layers share terrain depth (w-16), while clipping Z > 1
  # still discards the far side of the globe.
  (b'globePosition.z=globeComputeClippingZ(elevatedPos)*globePosition.w;if (u_projection_transition > 0.999) {return globePosition;}',b'globePosition.z=u_projection_transition>0.999?(globeComputeClippingZ(elevatedPos)>1.0?globeComputeClippingZ(elevatedPos)*globePosition.w:globePosition.w-16.0):globeComputeClippingZ(elevatedPos)*globePosition.w;if (u_projection_transition > 0.999) {return globePosition;}'),
  # Globe billboard circles follow DEM elevation instead of sea level.
  (b'gl_Position=interpolateProjection(circle_center+extrude,corner_vector,0.0);',b'gl_Position=interpolateProjection(circle_center+extrude,corner_vector,ele);'),
  # A ray pointing away from Earth only intersects behind the camera.
  (b'rayPlanetIntersection(e,i){const a=t.b5(e,i),r=',b'rayPlanetIntersection(e,i){const a=t.b5(e,i);if(a>=0)return null;const r='),
  # Draped imagery without DEM bounds must cover the elevated camera target.
  (b'if(n/=t.bE,l/=t.bE,n+=1,l+=1',b'if(!r?.terrain)n=l=a;if(n/=t.bE,l/=t.bE,n+=1,l+=1'),
  (b'_${e.y}_${(null==a?void 0:a.terrain)?',b'_${e.y}_${Math.round(i)}_${(null==a?void 0:a.terrain)?'),
  (b'const n=t.bf(this._globeViewProjMatrixNoCorrectionInverted)',b'const n=new Float64Array(this._globeViewProjMatrixNoCorrectionInverted)'),
  (b't.O(i,i,[0,0,-e]);const o=t.bz()',b't.O(i,i,[0,0,-e*(1+this.elevation/t.bE)]);const o=t.bz()'),
  (b't.b0(this._cameraPosition,this._cameraPosition,[0,0,1])',b't.b0(this._cameraPosition,this._cameraPosition,[0,0,1+this.elevation/t.bE])'),
  (b'o=Math.cos(i)*a+1,s=1/Math.sqrt(r*r+o*o)',b'o=Math.cos(i)*a+1+this.elevation/t.bE,s=1/Math.sqrt(r*r+o*o)')
 ]

# The raster shader already blends two samples. Keep the 2-D and overlay paths intact.
FADE_HELPERS = b"""
// For each manager, keep only keys and tile IDs. The manager owns the actual textures.
function geoLoomProgress(pair,now) {
    const elapsed=Math.max(0,now-pair.start)/pair.ms;
    return pair.out ? Math.min(1,pair.from+elapsed) : Math.max(0,pair.from-elapsed);
}
function geoLoomReady(manager,id) {
    const tile=manager.getLoadedTile(id);
    return tile && tile.texture ? tile : null;
}
function geoLoomRetain(manager,retained,terrain) {
    const previous=manager.geoLoomFade;
    const layer=terrain && manager.map.style._layers[manager.id];
    const duration=layer && layer.source===manager.id && layer.type==="raster" &&
        layer.paint.get("raster-fade-duration");
    if(!Number.isFinite(duration)||duration<=0||!manager.used) {
        manager.geoLoomFade=null;
        return;
    }
    const visible=new Map(), pairs=new Map(), extra=new Set(), hidden=new Set();
    for(const id of Object.values(retained)) {
        if(geoLoomReady(manager,id)) visible.set(id.key,id);
    }
    manager.geoLoomFade={visible,pairs,extra,hidden};
    if(!previous) return;
    const now=c(), ms=Math.min(duration,300);
    function link(child,out) {
        const old=previous.pairs.get(child.key);
        const candidates=out ? visible : previous.visible;
        let parent=old && (!out || visible.has(old.parent.key)) ? old.parent : null;
        if(!parent) {
            const floor=Math.max(manager._source.minzoom,child.overscaledZ-manager._maxFadingAncestorLevels);
            for(let z=child.overscaledZ-1;z>=floor;--z) {
                parent=candidates.get(child.scaledTo(z).key);
                if(parent) break;
            }
        }
        if(!parent || !geoLoomReady(manager,child)||!geoLoomReady(manager,parent)) return;
        const same=old && old.parent.key===parent.key;
        const from=same ? geoLoomProgress(old,now) : out ? 0 : 1;
        if(from===(out ? 1 : 0)) return;
        const pair=same && old.out===out && old.ms===ms ? old :
            {child,parent,start:now,from,ms,out};
        pairs.set(child.key,pair);
        const hold=out ? child : parent;
        if(!retained[hold.key]) {
            retained[hold.key]=hold;
            extra.add(hold.key);
            if(!out) hidden.add(hold.key);
        }
    }
    for(const child of visible.values()) {
        if(!previous.visible.has(child.key) || previous.pairs.has(child.key)) link(child,false);
    }
    for(const child of previous.visible.values()) {
        if(!visible.has(child.key)) link(child,true);
    }
    for(const pair of previous.pairs.values()) {
        if(pair.out && !visible.has(pair.child.key)) link(pair.child,true);
    }
}
function geoLoomFrame(manager,now) {
    const state=manager.geoLoomFade;
    if(!state || !state.pairs.size) return;
    const live=new Set();
    for(const [key,pair] of state.pairs) {
        pair.mix=geoLoomProgress(pair,now);
        if(pair.mix===(pair.out ? 1 : 0) || !geoLoomReady(manager,pair.parent) ||
                !geoLoomReady(manager,pair.child)) {
            state.pairs.delete(key);
            continue;
        }
        live.add(pair.child.key);
        live.add(pair.parent.key);
    }
    for(const key of state.extra) {
        if(live.has(key)) continue;
        state.extra.delete(key);
        state.hidden.delete(key);
        manager._removeTile(key);
    }
}
function geoLoomRaster(tile,manager,fallback) {
    const pair=manager.geoLoomFade?.pairs.get(tile.tileID.key);
    if(!pair) return fallback;
    const parent=geoLoomReady(manager,pair.parent);
    if(!parent) return fallback;
    const child=tile.tileID.canonical;
    const scale=2**(parent.tileID.canonical.z-child.z);
    fallback.parentTile=parent;
    fallback.parentScaleBy=scale;
    fallback.parentTopLeft=[child.x*scale%1,child.y*scale%1];
    fallback.fadeValues.fadeMix.mix=pair.mix;
    return fallback;
}
function geoLoomChanging(renderer,stack,key) {
    const style=renderer.painter.style;
    for(const layerId of stack) {
        const layer=style._layers[layerId];
        if(!layer || layer.id!==layer.source) continue;
        const pairs=style.tileManagers[layer.source]?.geoLoomFade?.pairs;
        if(pairs?.size && renderer._coordsAscending[layer.source][key]?.some(id=>pairs.has(id.key)))
            return true;
    }
    return false;
}
"""

FADE_PATCH = [
    (b'function Ar(e,i,a,r){', FADE_HELPERS+b'function Ar(e,i,a,r){'),
    (b'if(0===a||r)return o;if(e.fadingParentID)',
     b'if(0===a)return o;if(r)return geoLoomRaster(e,i,o);if(e.fadingParentID)'),
    # Update holds before MapLibre sends unretained textures to the out-of-view cache.
    (b'n?this._cleanUpRasterTiles(s):',
     b'(this.id==="hd"||this.id==="satellite")&&geoLoomRetain(this,s,i),n?this._cleanUpRasterTiles(s):'),
    (b'clearTiles(){this._shouldReloadOnResume',
     b'clearTiles(){this.geoLoomFade=null;this._shouldReloadOnResume'),
    (b'hasTransition(){return !!this._source.hasTransition()',
     b'hasTransition(){return !!this.geoLoomFade?.pairs.size||!!this._source.hasTransition()'),
    # Do not draw a parent kept solely as the second sampler of its children.
    (b'getVisibleCoordinates(e){const t=this.getRenderableIds(e).map',
     b'getVisibleCoordinates(e){let ids=this.getRenderableIds(e);'
     b'if(this.geoLoomFade?.hidden.size)ids=ids.filter(k=>!this.geoLoomFade.hidden.has(k));const t=ids.map'),
    # One timestamp for every quadrant, stack and stencil pass in the frame.
    (b'prepareForRender(e,t){this._stacks=[]',
     b'prepareForRender(e,t){const now=c();this._geoLoomAnimating=false;'
     b'for(const id of ["hd","satellite"]){const manager=e.tileManagers[id];'
     b'if(manager?.geoLoomFade){geoLoomFrame(manager,now);'
     b'if(manager.geoLoomFade.pairs.size)this._geoLoomAnimating=true;}}this._stacks=[]'),
    # A formerly nonempty list also changes when its last image leaves the view.
    (b'i&&i!==e.rttCoords[t]&&(e.rtt=[]);',
     b'i!==e.rttCoords[t]&&(i||this.painter.style.tileManagers[t]?.geoLoomFade)&&(e.rtt=[]);'),
    # Invalidate only the intersecting RTT stack, once more after the last mix.
    (b'for(const r of this._renderableTiles){if(this.pool.isFull()',
     b'for(const r of this._renderableTiles){const changing=this._geoLoomAnimating&&geoLoomChanging(this,i,r.tileID.key);'
     b'if(this.pool.isFull()'),
    (b'this._rttTiles.push(r),r.rtt[e])',
     b'this._rttTiles.push(r),r.rtt[e]&&!changing&&!r.rtt[e].changing)'),
    (b'r.rtt[e]={id:s.id,stamp:s.stamp}',b'r.rtt[e]={id:s.id,stamp:s.stamp,changing}'),
]


def digest(data):
    return hashlib.sha256(data).hexdigest()


def patch(data, pairs, undo=False):
    for before, after in reversed(pairs) if undo else pairs:
        old, new = (after, before) if undo else (before, after)
        if data.count(old) != 1:
            raise ValueError(f"Expected one MapLibre match for {old[:80]!r}")
        data = data.replace(old, new)
    return data


def generate(data, *, fade):
    data = data.replace(b"\r\n", b"\n")
    if FADE_HELPERS in data:
        data = patch(data, FADE_PATCH, undo=True)
    if digest(data) == GLOBE:
        data = patch(data, GLOBE_PATCH, undo=True)
    if digest(data) != UPSTREAM or b'var i="5.15.0";' not in data:
        raise ValueError("Unexpected MapLibre 5.15.0 input")
    baseline = patch(data, GLOBE_PATCH)
    if digest(baseline) != GLOBE:
        raise ValueError("GeoLoom globe patches changed")
    return patch(baseline, FADE_PATCH) if fade else baseline


def fetch():
    with urllib.request.urlopen(f"https://registry.npmjs.org/maplibre-gl/{VERSION}",timeout=30) as reply:
        meta = json.load(reply)
    url = f"https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-{VERSION}.tgz"
    if meta["version"] != VERSION or meta["dist"]["tarball"] != url:
        raise ValueError("Unexpected npm metadata")
    with urllib.request.urlopen(url,timeout=60) as reply:
        raw = reply.read()
    if "sha512-"+base64.b64encode(hashlib.sha512(raw).digest()).decode() != meta["dist"]["integrity"]:
        raise ValueError("MapLibre npm integrity mismatch")
    with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
        return {Path(f).name: archive.extractfile("package/"+f).read()
                for f in ("dist/maplibre-gl.js", "dist/maplibre-gl.css", "LICENSE.txt")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--local", action="store_true", help="reuse the checked-in JS, leaving CSS and license untouched")
    parser.add_argument("--terrain-fade", action="store_true", help="build the optional terrain fade experiment")
    args = parser.parse_args()
    files = {JS:(OUT / JS).read_bytes()} if args.local else fetch()
    candidate = generate(files[JS], fade=args.terrain_fade)
    if candidate != generate(candidate, fade=args.terrain_fade):
        raise ValueError("Non-reproducible MapLibre patch")
    files[JS] = candidate
    OUT.mkdir(parents=True,exist_ok=True)
    for name, content in files.items():
        dest = OUT / name
        if not dest.exists() or dest.read_bytes().replace(b"\r\n", b"\n") != content:
            dest.write_bytes(content)
    print(VERSION, "terrain-fade" if args.terrain_fade else "globe", "SHA256 (LF)", digest(candidate))


if __name__ == "__main__":
    main()
