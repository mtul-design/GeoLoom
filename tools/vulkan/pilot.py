"""Direct Vulkan terrain pilot. Drag to orbit, wheel to zoom, Esc to exit."""
import argparse
import ctypes
import json
import math
import os
import sys
from pathlib import Path
import time
import tkinter as tk

import numpy as np
from renderer import Renderer
from scene import LON, LAT, X, Y, N, SIDE, SIZE
from terrain import mesh, STEP, TILE_KM

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from render_lab.present import LAB, start_capture, finish_capture, read_events
from render_lab.report import summarize


EAST = ((LON+180)*N/360-X-SIDE/2)*TILE_KM
NORTH = (Y+SIDE/2-(1-math.asinh(math.tan(math.radians(LAT)))/math.pi)*N/2)*TILE_KM
TRAVEL = .05 * N/360*TILE_KM


def camera(aspect, yaw, pitch, radius, east=0, north=0, altitude=3.4):
    # World units are kilometres, +Y north, +Z up. Vulkan depth in [0, 1].
    a, b = map(math.radians, (yaw, pitch))
    back = np.array([math.sin(a)*math.sin(b), -math.cos(a)*math.sin(b), math.cos(b)])
    right = np.array([math.cos(a), math.sin(a), 0])
    view = np.eye(4)
    view[:3, :3] = [right, np.cross(back, right), back]
    view[:3, 3] = -view[:3, :3] @ (np.array([EAST+east, NORTH+north, altitude]) + back*radius)
    f = 1 / math.tan(math.radians(18.435))
    n, z = .1, 120
    return np.array([[f/aspect, 0, 0, 0], [0, -f, 0, 0],
                     [0, 0, z/(n-z), z*n/(n-z)], [0, 0, -1, 0]]) @ view


def flight(t):
    # Same ground track, heading and pitch as tools/render_lab/route.js.
    a = t * math.tau
    bearing = 125 + 360*t + 12*math.sin(2*a)
    pitch = 58 + 6*math.sin(2*a)
    distance = 8.0 * 2**(-.32*math.sin(a))
    return -bearing, pitch, distance, 7.5*math.sin(a), 7.5*math.cos(a)


def northwest_track(vertices):
    """Smoothed envelope of ridges within 1.5 km, including upcoming slopes."""
    t = np.linspace(0, 1, 721)
    offset = 35*t/math.sqrt(2)
    x = EAST+(42.439-LON)*80.94864-offset
    y = NORTH+(43.355-LAT)*111.31949+offset
    row = np.rint(SIZE/2-y/STEP).astype(int)
    col = np.rint(SIZE/2+x/STEP).astype(int)
    ground = vertices[row,col,2]
    ridge = np.array([vertices[r-4:r+5,c-4:c+5,2].max() for r,c in zip(row,col)])
    ahead = np.lib.stride_tricks.sliding_window_view(np.pad(ridge,(31,31),mode='edge'),63).max(1)
    kernel = np.hanning(61)
    altitude = np.convolve(np.pad(ahead,30,mode='edge'),kernel/kernel.sum(),'valid')+.65
    if np.min(altitude-ground)<.6:
        raise RuntimeError('Northwest clearance check failed')
    return np.column_stack((x,y,altitude,ground))


def northwest_pose(track, t):
    u = t*(len(track)-1)
    i = min(int(u),len(track)-2)
    eye = track[i,:3]+(track[i+1,:3]-track[i,:3])*(u-i)
    pitch = 83-2*math.cos(math.tau*t)
    return 45, pitch, 0, eye[0]-EAST, eye[1]-NORTH, eye[2]


def flight_stats(vertices, seconds):
    points = []
    clearance = []
    for t in np.linspace(0, 1, 721):
        yaw, pitch, radius, x, y = flight(t)
        a, b = np.radians([yaw, pitch])
        east = EAST+x+math.sin(a)*math.sin(b)*radius
        north = NORTH+y-math.cos(a)*math.sin(b)*radius
        z = 3.4+math.cos(b)*radius
        row = round(SIZE//2-north/STEP)
        col = round(SIZE//2+east/STEP)
        if not (0 <= row <= SIZE and 0 <= col <= SIZE):
            raise RuntimeError('Camera outside terrain')
        clearance.append(z-float(vertices[row, col, 2]))
        points.append([east, north, z])
    if min(clearance) <= 0:
        raise RuntimeError('Camera below terrain')
    km = np.linalg.norm(np.diff(points, axis=0), axis=1).sum()
    return dict(plannedCameraKm=km, kmPerSecond=km/seconds, minClearanceKm=min(clearance))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seconds', type=int, choices=range(1, 601), metavar='1..600')
    parser.add_argument('--width', type=int, default=1920)
    parser.add_argument('--height', type=int, default=992)
    parser.add_argument('--route', choices=['flight','pan','northwest'], default='flight')
    parser.add_argument('--present', action='store_true')
    args = parser.parse_args()
    if args.present and not args.seconds:
        parser.error('--present requires --seconds')
    w, h = args.width, args.height
    if not (320 <= w <= 4096 and 240 <= h <= 2160):
        parser.error('Invalid size')
    ctypes.windll.user32.SetProcessDPIAware()
    root = tk.Tk()
    root.title('GeoLoom Vulkan · Esri, Maxar, Earthstar Geographics, GIS User Community · DEM Mapzen')
    root.resizable(False, False)
    root.geometry(f'{w}x{h}+0+0')
    root.update()
    data = mesh()
    if args.seconds and args.route == 'flight':
        print(json.dumps(flight_stats(data[0], args.seconds)), flush=True)
    if args.route == 'northwest':
        track = northwest_track(data[0])
        km = np.linalg.norm(np.diff(track[:,:3], axis=0), axis=1).sum()
        print(json.dumps(dict(cameraKm=km, kmPerSecond=km/args.seconds if args.seconds else None,
                              minClearanceKm=float(min(track[:,2]-track[:,3])))), flush=True)
    renderer = Renderer(root.winfo_id(), w, h, *data)
    del data
    print(renderer.gpu, flush=True)
    state = [0, 58, 10]
    drag = [0, 0]
    running = True
    wake = tk.BooleanVar(root)
    def refresh(*_):
        wake.set(True)

    root.bind('<Expose>', refresh)

    def stop(*_):
        nonlocal running
        running = False
        wake.set(True)

    def orbit(e):
        state[0] += .3*(e.x-drag[0])
        state[1] = np.clip(state[1]+.2*(e.y-drag[1]), 0, 78)
        drag[:] = e.x, e.y
        wake.set(True)

    def zoom(e):
        state[2] = np.clip(state[2]*.9**(e.delta/120), 6, 32)
        wake.set(True)

    def reset(*_):
        state[:] = [0, 58, 10]
        wake.set(True)

    root.bind('<Escape>', stop)
    root.protocol('WM_DELETE_WINDOW', stop)
    if not args.seconds:
        root.bind('<Home>', reset)
        root.bind('<Button-1>', lambda e: drag.__setitem__(slice(None), [e.x, e.y]))
        root.bind('<B1-Motion>', orbit)
        root.bind('<MouseWheel>', zoom)
    times = []
    capture = None
    try:
        def pose(t):
            if not args.seconds:
                return camera(w/h, *state)
            if args.route == 'northwest':
                return camera(w/h, *northwest_pose(track,t))
            if args.route == 'flight':
                return camera(w/h, *flight(t))
            return camera(w/h, *state, TRAVEL*(1-abs(2*t-1)))

        if args.seconds:
            # Audit the orbit outside the timed interval. No readbacks during flight.
            first = None
            changed = worst = 0
            samples = 2 if args.route == 'pan' else 24
            for i in range(samples):
                root.update()
                if not running:
                    raise RuntimeError('Benchmark interrupted')
                fraction = i/(samples-1) if args.route == 'northwest' else i/samples
                frame = renderer.draw(pose(fraction), verify=True)
                center = frame[h//4:3*h//4, w//4:3*w//4, :3]
                if center.std(axis=(0, 1)).min() < 5:
                    raise RuntimeError(f'No textured terrain at checkpoint {i}')
                if first is None:
                    first = frame
                elif i == samples//2:
                    changed = np.mean(np.any(first != frame, axis=2))
                # Sky above the horizon is expected on the shallow leg.
                lower = frame[3*h//4:] if args.route == 'northwest' else frame
                background = np.mean(np.all(np.abs(lower[::3, ::3, :3].astype('i2')-[184,209,232])<=1, axis=2))
                worst = max(worst, background)
                if background > .0001:
                    print(f'Checkpoint {i}, clear {background:.3%}', flush=True)
            print(f'Changed {changed:.1%}, worst clear {worst:.3%}', flush=True)
            if changed < .25 or worst > .0001:
                raise RuntimeError('No movement or camera exceeds local scene bounds')
        if args.present:
            capture = start_capture(os.getpid(), LAB/f'native-{time.time_ns()}.csv', args.seconds+5)
            until = time.perf_counter()+2
            while time.perf_counter() < until:
                root.update()
                renderer.draw(pose(0))
        for _ in range(10):
            renderer.draw(pose(0))
        start = time.perf_counter()
        times.append(start)
        focused = True
        end = start + (args.seconds or 0)
        last_pose = None
        while running:
            root.update()
            focused &= root.focus_displayof() is not None
            t = time.perf_counter()-start
            if not running or (args.seconds and times[-1] >= end):
                break
            if not args.seconds and last_pose == tuple(state):
                root.wait_variable(wake)
                last_pose = None
                continue
            last_pose = tuple(state)
            renderer.draw(pose(min(t/args.seconds, 1) if args.seconds else 0))
            if args.seconds:
                times.append(time.perf_counter())
        if capture and running:
            for _ in range(12):
                renderer.draw(pose(0))
        if args.seconds:
            if not running:
                raise RuntimeError('Benchmark interrupted')
            submit = summarize([x*1000 for x in times], start_ms=start*1000, end_ms=end*1000)
            print(json.dumps(dict(route=args.route, gpu=renderer.gpu, size=[w,h], focused=focused, submit=submit)))
    finally:
        renderer.close()
        root.destroy()
        if capture:
            stats = finish_capture(capture)
            if stats['status']=='ok' and stats['chains']==1 and running and len(times)>1:
                displayed = [r['display_ms'] for r in read_events(capture.path, capture.pid)
                             if r['displayed']]
                stats['motion'] = summarize(displayed, start_ms=start*1000, end_ms=end*1000)
            print(json.dumps(stats))


if __name__ == '__main__':
    main()
