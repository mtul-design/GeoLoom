"""Indexed terrain blocks. Keep shared vertices at all block boundaries."""
import math
import numpy as np
from scene import OUTPUT, SIZE, LAT, N

TILE_KM = math.tau * 6378.137 * math.cos(math.radians(LAT)) / N
STEP = TILE_KM/256
BLOCK = 64
PER_BLOCK = BLOCK*BLOCK*6


def mesh():
    n = SIZE + 1
    heights = np.fromfile(OUTPUT/'elev.f32', '<f4').reshape(n,n)
    vertices = np.empty((n,n,5), '<f4')
    axis = np.arange(n, dtype='f')
    vertices[:,:,0] = (axis-SIZE//2)*STEP
    vertices[:,:,1] = ((SIZE//2-axis)*STEP)[:,None]
    vertices[:,:,2] = heights/1000
    vertices[:,:,3] = axis/SIZE
    vertices[:,:,4] = axis[:,None]/SIZE
    texture = np.memmap(OUTPUT/'detail.rgba', mode='r', dtype='u1', shape=(SIZE*4, SIZE*4, 4))
    return vertices, *blocks(vertices), texture


def blocks(vertices):
    n = len(vertices)
    assert (n-1)%BLOCK == 0
    cells = (n-1)//BLOCK
    y,x = np.indices((BLOCK,BLOCK), dtype='uint32')
    local = ((y*n+x)[:,:,None] + np.array([0,n,1,1,n,n+1], dtype='uint32')).ravel()
    indices = np.empty((cells*cells, PER_BLOCK), 'uint32')
    bounds = np.empty((cells*cells, 2, 3), 'f')
    for i in range(len(indices)):
        y,x = divmod(i,cells)
        row,col = y*BLOCK,x*BLOCK
        indices[i] = local + row*n+col
        patch = vertices[row:row+BLOCK+1, col:col+BLOCK+1]
        bounds[i,0] = patch[0,0,0], patch[-1,0,1], patch[:,:,2].min()
        bounds[i,1] = patch[0,-1,0], patch[0,0,1], patch[:,:,2].max()
    return indices, bounds


def visible_ranges(bounds, matrix):
    # AABB positive vertex test against Vulkan's six clip half-spaces.
    x,y,z,w = matrix
    planes = np.array([w+x,w-x,w+y,w-y,z,w-z])
    visible = np.ones(len(bounds), dtype=bool)
    for plane in planes:
        extent = sum(bounds[:,int(v>=0),k]*v for k,v in enumerate(plane[:3]))
        visible &= extent+plane[3] >= -.001
    edges = np.flatnonzero(np.diff(np.r_[False,visible,False]))
    for start,stop in edges.reshape(-1,2):
        yield int(start)*PER_BLOCK, int(stop-start)*PER_BLOCK
