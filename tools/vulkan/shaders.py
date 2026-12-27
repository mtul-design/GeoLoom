"""SPIR-V 1.0 shaders for the terrain prototype, assembled without a Vulkan SDK."""

import struct


def _module(*instructions):
    # Strings are symbolic result IDs, integers are literal words. Resolve
    # forward references (entry point and decorations) in first-use order.
    ids = {}
    words = [0x07230203, 0x00010000, 0, 0, 0]
    for opcode, *args in instructions:
        words.append(((len(args) + 1) << 16) | opcode)
        for arg in args:
            if isinstance(arg, str):
                arg = ids.setdefault(arg, len(ids) + 1)
            words.append(arg)
    words[3] = len(ids) + 1
    return struct.pack(f"<{len(words)}I", *words)


_HEADER = (
    (17, 1),  # Shader
    (14, 0, 1),  # Logical, GLSL450
)
_NAME = (0x6E69616D, 0)  # NUL-terminated "main"
_TYPES = (
    (19, "void"),
    (33, "function", "void"),
    (22, "float", 32),
    (23, "vec4", "float", 4),
    (32, "input4", 1, "vec4"),
    (32, "output4", 3, "vec4"),
)
_MAIN = (
    (54, "void", "main", 0, "function"),
    (248, "entry"),
)
_UV_TYPES = (
    (23, "vec2", "float", 2),
    (32, "input2", 1, "vec2"),
    (32, "output2", 3, "vec2"),
)
_END = (
    (253,),  # Return
    (56,),  # FunctionEnd
)


def vertex(textured: bool = False) -> bytes:
    """Apply the 64-byte column-major push constant and interpolate color or UV."""
    varying = "vec2" if textured else "vec4"
    return _module(
        *_HEADER,
        (15, 0, "main", *_NAME, "position", "attrIn", "perVertex", "attrOut"),
        (71, "position", 30, 0),  # Location
        (71, "attrIn", 30, 1),
        (71, "attrOut", 30, 0),
        (71, "outputs", 2),  # Block
        (72, "outputs", 0, 11, 0),  # BuiltIn Position
        (71, "constants", 2),  # Block
        (72, "constants", 0, 5),  # ColMajor
        (72, "constants", 0, 7, 16),  # MatrixStride
        (72, "constants", 0, 35, 0),  # Offset
        *_TYPES,
        *(_UV_TYPES if textured else ()),
        (21, "uint", 32, 0),
        (43, "uint", "zero", 0),
        (43, "float", "one", 0x3F800000),
        (23, "vec3", "float", 3),
        (24, "mat4", "vec4", 4),
        (30, "constants", "mat4"),
        (30, "outputs", "vec4"),
        (32, "input3", 1, "vec3"),
        (32, "outputBlock", 3, "outputs"),
        (32, "pushBlock", 9, "constants"),
        (32, "pushMatrix", 9, "mat4"),
        (59, "input3", "position", 1),
        (59, "input2" if textured else "input4", "attrIn", 1),
        (59, "outputBlock", "perVertex", 3),
        (59, "output2" if textured else "output4", "attrOut", 3),
        (59, "pushBlock", "push", 9),
        *_MAIN,
        (61, "vec3", "xyz", "position"),
        (80, "vec4", "point", "xyz", "one"),  # CompositeConstruct
        (65, "pushMatrix", "matrixPtr", "push", "zero"),  # AccessChain
        (61, "mat4", "mvp", "matrixPtr"),
        (145, "vec4", "clip", "mvp", "point"),  # MatrixTimesVector
        (65, "output4", "positionPtr", "perVertex", "zero"),
        (62, "positionPtr", "clip"),
        (61, varying, "value", "attrIn"),
        (62, "attrOut", "value"),
        *_END,
    )


def _float(name, value):
    bits, = struct.unpack("<I", struct.pack("<f", value))
    return (43, "float", name, bits)


def fragment(textured: bool = False) -> bytes:
    """Write vertex color or a textured slope with depth-dependent haze."""
    header, extra_inputs = _HEADER, ()
    bindings = resources = ()
    shade = ((61, "vec4", "rgba", "attrIn"),)
    if textured:
        # Import extended instructions before the memory model declaration.
        glsl = (11, "glsl", *struct.unpack("<4I", b"GLSL.std.450" + bytes(4)))
        header = (_HEADER[0], glsl, _HEADER[1])
        extra_inputs = ("fragCoord",)
        bindings = (
            (71, "fragCoord", 11, 15),  # BuiltIn FragCoord
            (71, "atlas", 34, 0),  # DescriptorSet
            (71, "atlas", 33, 0),  # Binding
        )
        resources = (
            *_UV_TYPES,
            (25, "image", "float", 1, 0, 0, 0, 1, 0),  # Sampled 2D image
            (27, "sampler2D", "image"),  # TypeSampledImage
            (32, "samplerPtr", 0, "sampler2D"),  # UniformConstant
            # Projection makes FragCoord.w the reciprocal eye depth in km.
            _float("far", 0.0167),
            _float("near", 0.0833),
            _float("red", 0.72),
            _float("green", 0.82),
            _float("blue", 0.91),
            _float("alpha", 1.0),
            (44, "vec4", "haze", "red", "green", "blue", "alpha"),
            (59, "input4", "fragCoord", 1),
            (59, "samplerPtr", "atlas", 0),
        )
        shade = (
            (61, "vec2", "uv", "attrIn"),
            (61, "sampler2D", "sampler", "atlas"),
            (87, "vec4", "texel", "sampler", "uv"),  # ImageSampleImplicitLod
            (61, "vec4", "coord", "fragCoord"),
            (81, "float", "w", "coord", 3),  # CompositeExtract
            (12, "float", "t", "glsl", 49, "far", "near", "w"),  # SmoothStep
            (80, "vec4", "weight", "t", "t", "t", "t"),
            (12, "vec4", "rgba", "glsl", 46, "haze", "texel", "weight"),  # FMix
        )
    return _module(
        *header,
        (15, 4, "main", *_NAME, "attrIn", "attrOut", *extra_inputs),
        (16, "main", 7),  # OriginUpperLeft
        (71, "attrIn", 30, 0),
        (71, "attrOut", 30, 0),
        *bindings,
        *_TYPES,
        *resources,
        (59, "input2" if textured else "input4", "attrIn", 1),
        (59, "output4", "attrOut", 3),
        *_MAIN,
        *shade,
        (62, "attrOut", "rgba"),
        *_END,
    )
