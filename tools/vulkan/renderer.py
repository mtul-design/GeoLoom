"""Minimal Windows x64 Vulkan 1.3 terrain pilot. One graphics/present queue."""
import ctypes as C
import struct
import numpy as np
import shaders
from terrain import visible_ranges

if C.sizeof(C.c_void_p) != 8:
    raise RuntimeError('This pilot requires a 64-bit Python process')

vk = C.WinDLL("vulkan-1.dll", winmode=0x800)
U, P = C.c_uint32, C.c_void_p
ALL = 0xffffffff
# Structures are packed using native x64 alignment. Keep pointed-to storage
# alive through each group of calls, including nested Vulkan create infos.
arena = []


def ptr(data):
    buf = C.create_string_buffer(data)
    arena.append(buf)
    return C.addressof(buf)


def pack(fmt, *args):
    return ptr(struct.pack('@' + fmt + '0P', *args))


def info(kind, fmt='', *args):
    return pack('IP' + fmt, kind, 0, *args)


def call(name, *args, check=True):
    fn = getattr(vk, 'vk' + name)
    rc = fn(*(P(x) if isinstance(x, int) else x for x in args))
    if check and rc != 0:
        raise RuntimeError(f'{name}: VkResult {rc}')


def void(name, *args):
    call(name, *args, check=False)


def create(name, *args):
    out = P()
    call('Create' + name, *args, None, C.byref(out))
    return out.value


def entries(name, *args, size=8):
    n = U()
    call(name, *args, C.byref(n), None)
    a = (C.c_uint64 * (n.value * size // 8))()
    call(name, *args, C.byref(n), a)
    return list(a)


class Renderer:
    def __init__(self, hwnd, width, height, vertices, indices, bounds, texture):
        self.w, self.h = width, height
        app = info(0, 'PIPII', ptr(b'GeoLoom'), 1, 0, 0, (1 << 22) | (3 << 12))
        extensions = pack('PP', ptr(b'VK_KHR_surface'), ptr(b'VK_KHR_win32_surface'))
        self.instance = instance = create('Instance', info(1, 'IPIPIP', 0, app, 0, 0, 2, extensions))
        module = C.windll.kernel32.GetModuleHandleW
        module.restype = P
        self.surface = surface = create('Win32SurfaceKHR', instance,
            info(1000009000, 'IPP', 0, module(None), hwnd))
        physical, family = self.select_device()
        self.physical = physical
        qinfo = info(2, 'IIIP', 0, family, 1, pack('f', 1.0))
        feature = info(1000044003, 'I', 1)  # dynamicRendering
        device_info = pack('IPII PIPIPP', 3, feature, 0, 1, qinfo, 0, 0, 1,
                           pack('P', ptr(b'VK_KHR_swapchain')), 0)
        self.device = d = create('Device', physical, device_info)
        queue = P()
        void('GetDeviceQueue', d, family, 0, C.byref(queue))
        self.queue = queue.value
        props = (U * 256)()
        void('GetPhysicalDeviceMemoryProperties', physical, props)
        self.memory_types = [props[1 + 2*i] for i in range(props[0])]
        caps = (U * 13)()
        call('GetPhysicalDeviceSurfaceCapabilitiesKHR', physical, surface, caps)
        if tuple(caps[2:4]) != (width, height):
            raise RuntimeError(f'Unexpected surface size {caps[2:4]}')
        formats = entries('GetPhysicalDeviceSurfaceFormatsKHR', physical, surface)
        if 44 not in formats:
            raise RuntimeError('BGRA8 UNORM with sRGB nonlinear output required')
        if caps[12] & 17 != 17 or not caps[11] & 1:
            raise RuntimeError('Opaque color attachment and transfer source required')
        count = min(max(3, caps[0]), caps[1] or ALL)
        sci = info(1000001000, 'IP9IP4IP', 0, surface, count, 44, 0, width, height,
                   1, 17, 0, 0, 0, caps[10], 1, 2, 1, 0)
        self.swap = create('SwapchainKHR', d, sci)
        self.images = entries('GetSwapchainImagesKHR', d, self.swap)
        self.views = [self.view(img, 44, 1) for img in self.images]
        self.depth = create('Image', d, info(14, '13IPI', 0, 1, 126, width, height, 1,
                            1, 1, 1, 0, 32, 0, 0, 0, 0))
        self.depth_mem = self.allocate(self.depth, 'Image', 1)
        self.depth_view = self.view(self.depth, 126, 2)
        self.vertex = self.buffer(vertices, 128)
        self.index = self.buffer(indices, 64)
        self.bounds = bounds
        self.pool = create('CommandPool', d, info(39, 'II', 2, family))
        cmd = P()
        call('AllocateCommandBuffers', d, info(40, 'PII', self.pool, 0, 1), C.byref(cmd))
        self.cmd = cmd.value
        self.upload_texture(texture)
        self.make_pipeline()
        self.ready = create('Semaphore', d, info(9, 'I', 0))
        self.finished = [create('Semaphore', d, info(9, 'I', 0)) for _ in self.images]
        self.fence = create('Fence', d, info(8, 'I', 1))
        arena.clear()

    def select_device(self):
        for gpu in entries('EnumeratePhysicalDevices', self.instance):
            props = C.create_string_buffer(4096)
            void('GetPhysicalDeviceProperties', gpu, props)
            if struct.unpack_from('I', props)[0] < (1 << 22) + (3 << 12):
                continue
            n = U()
            void('GetPhysicalDeviceQueueFamilyProperties', gpu, C.byref(n), None)
            families = (U * (6*n.value))()
            void('GetPhysicalDeviceQueueFamilyProperties', gpu, C.byref(n), families)
            for i in range(n.value):
                supported = U()
                call('GetPhysicalDeviceSurfaceSupportKHR', gpu, i, self.surface, C.byref(supported))
                if families[6*i] & 1 and supported.value:
                    self.gpu = props.raw[20:276].split(b'\0')[0].decode()
                    return gpu, i
        raise RuntimeError('No Vulkan 1.3 graphics and present queue')

    def allocate(self, obj, kind, flags):
        req = (C.c_uint64 * 3)()
        void('Get' + kind + 'MemoryRequirements', self.device, obj, req)
        index = next(i for i, f in enumerate(self.memory_types)
                     if f & flags == flags and req[2] & (1 << i))
        memory = P()
        call('AllocateMemory', self.device, info(5, 'QI', req[0], index), None, C.byref(memory))
        call('Bind' + kind + 'Memory', self.device, obj, memory.value, 0)
        return memory.value

    def buffer(self, data, usage):
        b = create('Buffer', self.device, info(12, 'IQIIIP', 0, data.nbytes, usage, 0, 0, 0))
        mem = self.allocate(b, 'Buffer', 6)
        address = P()
        call('MapMemory', self.device, mem, 0, data.nbytes, 0, C.byref(address))
        C.memmove(address, data.ctypes.data, data.nbytes)
        void('UnmapMemory', self.device, mem)
        return b, mem

    def view(self, img, fmt, aspect):
        return create('ImageView', self.device, info(15, 'IP11I', 0, img, 1, fmt,
                      0, 0, 0, 0, aspect, 0, 1, 0, 1))


    def upload_texture(self, pixels):
        d, cmd = self.device, self.cmd
        staging, memory = self.buffer(pixels, 1)
        self.texture = create('Image', d, info(14, '13IPI', 0, 1, 37, pixels.shape[1], pixels.shape[0], 1,
                              1, 1, 1, 0, 6, 0, 0, 0, 0))
        self.texture_mem = self.allocate(self.texture, 'Image', 1)
        self.texture_view = self.view(self.texture, 37, 1)
        call('BeginCommandBuffer', cmd, info(42, 'IP', 1, 0))
        self.barrier(self.texture, 0, 7, 1, 1, 4096, 0, 4096)
        region = pack('Q12I', 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, pixels.shape[1], pixels.shape[0], 1)
        void('CmdCopyBufferToImage', cmd, staging, self.texture, 7, 1, region)
        self.barrier(self.texture, 7, 5, 1, 4096, 128, 4096, 32)
        call('EndCommandBuffer', cmd)
        submit = info(4, 'IPPIPIP', 0, 0, 0, 1, pack('P', cmd), 0, 0)
        call('QueueSubmit', self.queue, 1, submit, 0)
        call('QueueWaitIdle', self.queue)
        void('DestroyBuffer', d, staging, None)
        void('FreeMemory', d, memory, None)
        self.sampler = create('Sampler', d, info(31, '7IfIfIIffII', 0, 1, 1, 0, 2, 2, 2,
                              0, 0, 1, 0, 0, 0, 0, 0, 0))
        binding = pack('4IP', 0, 1, 1, 16, 0)
        self.set_layout = create('DescriptorSetLayout', d, info(32, 'IIP', 0, 1, binding))
        self.descriptors = create('DescriptorPool', d, info(33, 'IIIP', 0, 1, 1, pack('II', 1, 1)))
        desc = P()
        call('AllocateDescriptorSets', d, info(34, 'PIP', self.descriptors, 1,
                                                pack('P', self.set_layout)), C.byref(desc))
        self.desc = desc.value
        image = pack('PPI', self.sampler, self.texture_view, 5)
        write = info(35, 'P4I3P', self.desc, 0, 0, 1, 1, image, 0, 0)
        void('UpdateDescriptorSets', d, 1, write, 0, 0)

    def make_pipeline(self):
        d = self.device
        self.layout = create('PipelineLayout', d, info(30, 'IIPIP', 0, 1, pack('P', self.set_layout), 1, pack('III', 1, 0, 64)))
        stages = bytearray()
        for stage, code in [(1, shaders.vertex(textured=True)), (16, shaders.fragment(textured=True))]:
            module = create('ShaderModule', d, info(16, 'IQP', 0, len(code), ptr(code)))
            stages += struct.pack('@IPII3P', 18, 0, 0, stage, module, ptr(b'main'), 0)
        bindings = pack('III', 0, 20, 0)
        attributes = pack('8I', 0, 0, 106, 0, 1, 0, 103, 12)
        vertex = info(19, 'IIPIP', 0, 1, bindings, 2, attributes)
        assembly = info(20, 'III', 0, 3, 0)
        viewport = info(22, 'IIPIP', 0, 1, pack('6f', 0, 0, self.w, self.h, 0, 1),
                        1, pack('4I', 0, 0, self.w, self.h))
        raster = info(23, '7I4f', *([0]*7), 0, 0, 0, 1)
        samples = info(24, 'IIIfPII', 0, 1, 0, 0, 0, 0, 0)
        depth = info(25, '20I2f', 0, 1, 1, 1, *([0]*16), 0, 1)
        blend = info(26, '4IP4f', 0, 0, 0, 1, pack('8I', *([0]*7), 15), 0, 0, 0, 0)
        rendering = info(1000044002, 'IIPII', 0, 1, pack('I', 44), 126, 0)
        spec = pack('IPII12PIPi', 28, rendering, 0, 2, ptr(bytes(stages)), vertex,
                    assembly, 0, viewport, raster, samples, depth, blend, 0, self.layout, 0, 0, 0, -1)
        pipeline = P()
        call('CreateGraphicsPipelines', d, 0, 1, spec, None, C.byref(pipeline))
        self.pipeline = pipeline.value
        for offset in (24, 72):
            void('DestroyShaderModule', d, struct.unpack_from('@P', stages, offset)[0], None)

    def barrier(self, image, old, new, aspect, src_stage, dst_stage, src, dst):
        barrier = info(45, '6IP5I', src, dst, old, new, ALL, ALL, image, aspect, 0, 1, 0, 1)
        void('CmdPipelineBarrier', self.cmd, src_stage, dst_stage, 0, 0, 0, 0, 0, 1, barrier)

    def draw(self, mvp, verify=False):
        d, cmd = self.device, self.cmd
        fence = pack('P', self.fence)
        timeout = C.c_uint64(5_000_000_000)
        call('WaitForFences', d, 1, fence, 1, timeout)
        slot = U()
        call('AcquireNextImageKHR', d, self.swap, timeout, self.ready, 0, C.byref(slot))
        i = slot.value
        call('ResetFences', d, 1, fence)
        call('BeginCommandBuffer', cmd, info(42, 'IP', 1, 0))
        self.barrier(self.images[i], 0, 2, 1, 1024, 1024, 0, 256)
        self.barrier(self.depth, 0, 3, 2, 1, 768, 0, 1536)
        color = info(1000044001, 'PIIPIII4f', self.views[i], 2, 0, 0, 0, 1, 0, .72, .82, .91, 1)
        depth = info(1000044001, 'PIIPIII4f', self.depth_view, 3, 0, 0, 0, 1, 1, 1, 0, 0, 0)
        rendering = info(1000044000, '8I3P', 0, 0, 0, self.w, self.h, 1, 0, 1, color, depth, 0)
        void('CmdBeginRendering', cmd, rendering)
        void('CmdBindPipeline', cmd, 0, self.pipeline)
        void('CmdBindDescriptorSets', cmd, 0, self.layout, 0, 1, pack('P', self.desc), 0, 0)
        void('CmdBindVertexBuffers', cmd, 0, 1, pack('P', self.vertex[0]), pack('Q', 0))
        void('CmdBindIndexBuffer', cmd, self.index[0], 0, 1)
        void('CmdPushConstants', cmd, self.layout, 1, 0, 64, ptr(mvp.astype('f').tobytes(order='F')))
        for start,count in visible_ranges(self.bounds, mvp):
            void('CmdDrawIndexed', cmd, count, 1, start, 0, 0)
        void('CmdEndRendering', cmd)
        if verify:
            readback, memory = self.buffer(np.zeros(self.w*self.h*4, 'u1'), 2)
            self.barrier(self.images[i], 2, 6, 1, 1024, 4096, 256, 2048)
            region = pack('Q12I', 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, self.w, self.h, 1)
            void('CmdCopyImageToBuffer', cmd, self.images[i], 6, readback, 1, region)
            host = info(46, 'II', 4096, 8192)
            void('CmdPipelineBarrier', cmd, 4096, 16384, 0, 1, host, 0, 0, 0, 0)
            self.barrier(self.images[i], 6, 1000001002, 1, 4096, 8192, 2048, 0)
        else:
            self.barrier(self.images[i], 2, 1000001002, 1, 1024, 8192, 256, 0)
        call('EndCommandBuffer', cmd)
        done = pack('P', self.finished[i])
        submit = info(4, 'IPPIPIP', 1, pack('P', self.ready), pack('I', 1024),
                      1, pack('P', cmd), 1, done)
        call('QueueSubmit', self.queue, 1, submit, self.fence)
        present = info(1000001001, 'IPIPPP', 1, done, 1, pack('P', self.swap), pack('I', i), 0)
        call('QueuePresentKHR', self.queue, present)
        arena.clear()
        if verify:
            call('QueueWaitIdle', self.queue)
            size = self.w*self.h*4
            address = P()
            call('MapMemory', d, memory, 0, size, 0, C.byref(address))
            data = C.string_at(address, size)
            void('UnmapMemory', d, memory)
            void('DestroyBuffer', d, readback, None)
            void('FreeMemory', d, memory, None)
            return np.frombuffer(data, 'u1').reshape(self.h, self.w, 4)

    def close(self):
        d = self.device
        call('DeviceWaitIdle', d)
        for kind, handles in [('CommandPool', [self.pool]), ('Pipeline', [self.pipeline]),
                              ('PipelineLayout', [self.layout]), ('Fence', [self.fence]),
                              ('Semaphore', [self.ready, *self.finished]),
                              ('DescriptorPool', [self.descriptors]), ('DescriptorSetLayout', [self.set_layout]),
                              ('Sampler', [self.sampler]), ('ImageView', [self.texture_view, self.depth_view, *self.views]),
                              ('Image', [self.depth, self.texture]),
                              ('Buffer', [self.vertex[0], self.index[0]]), ('SwapchainKHR', [self.swap])]:
            for handle in handles:
                void('Destroy' + kind, d, handle, None)
        for mem in (self.texture_mem, self.vertex[1], self.index[1], self.depth_mem):
            void('FreeMemory', d, mem, None)
        void('DestroyDevice', d, None)
        void('DestroySurfaceKHR', self.instance, self.surface, None)
        void('DestroyInstance', self.instance, None)
