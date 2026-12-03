"""Convert the official microDuck ONNX policies (obs normaliser + Gemm/ELU MLP) into JSON so they can be
served by static hosts that refuse .onnx and run in plain JS (src/control/mlp.js).
Weights are stored as base64 float32 little-endian, so values are bit-exact.
Only the exact graph shape of the official exports is accepted (Sub, Div, then Gemm[transB=1]/Elu pairs).
Usage: python tools/onnx_to_json.py public/policies/*.onnx"""
import sys, json, base64, os
import numpy as np, onnx
from onnx import numpy_helper

def b64(a): return base64.b64encode(np.ascontiguousarray(a, dtype='<f4').tobytes()).decode()

for path in sys.argv[1:]:
    m = onnx.load(path)
    init = {i.name: numpy_helper.to_array(i) for i in m.graph.initializer}
    nodes = list(m.graph.node)
    attr = lambda n: {a.name: onnx.helper.get_attribute_value(a) for a in n.attribute}
    assert nodes[0].op_type == 'Sub' and nodes[1].op_type == 'Div', path
    mean, div = init[nodes[0].input[1]].reshape(-1), init[nodes[1].input[1]].reshape(-1)
    layers = []
    rest = nodes[2:]
    i = 0
    while i < len(rest):
        g = rest[i]; a = attr(g)
        assert g.op_type == 'Gemm' and a.get('transB') == 1 and a.get('alpha', 1.0) == 1.0 and a.get('beta', 1.0) == 1.0, (path, g)
        W, b = init[g.input[1]], init[g.input[2]]
        elu = i + 1 < len(rest) and rest[i + 1].op_type == 'Elu'
        if elu: assert attr(rest[i + 1]).get('alpha', 1.0) == 1.0
        layers.append({'out': int(W.shape[0]), 'in': int(W.shape[1]), 'W': b64(W), 'b': b64(b), 'elu': elu})
        i += 2 if elu else 1
    assert not layers[-1]['elu'] and m.graph.output[0].name == rest[-1].output[0], path
    meta = {p.key: p.value for p in m.metadata_props}
    out = {'source': os.path.basename(path), 'license': 'Apache-2.0, pollen-robotics/microduck-policies',
           'format': 'obs -> (obs-mean)/div -> [Gemm(W^T)+b, ELU]* -> actions; float32 LE base64',
           'input': m.graph.input[0].name, 'output': m.graph.output[0].name,
           'mean': b64(mean), 'div': b64(div), 'layers': layers, 'metadata': meta}
    dst = path[:-5] + '.json'
    json.dump(out, open(dst, 'w'), separators=(',', ':'))
    print(os.path.basename(dst), [l['out'] for l in layers], os.path.getsize(dst))
