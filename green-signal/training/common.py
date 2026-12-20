# Small helpers used by prepare.py and train.py.
import os, subprocess
import numpy as np, cv2, torch
from torchvision.ops import batched_nms
from yolox.models import YOLOX, YOLOPAFPN, YOLOXHead

SIZES = {'tiny': (.33, .375), 's': (.33, .5), 'x': (1.33, 1.25)}

def build(size, classes):
    d, w = SIZES[size]
    m = YOLOX(YOLOPAFPN(d, w, act='silu'), YOLOXHead(classes, w, act='silu'))
    for x in m.modules():
        if isinstance(x, torch.nn.BatchNorm2d): x.eps, x.momentum = 1e-3, .03
    return m

def coco_weights(size):
    p = f'/kaggle/tmp/yolox_{size}.pth'
    if not os.path.exists(p):
        subprocess.run(['wget', '-q', '-O', p, f'https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_{size}.pth'], check=True)
    return torch.load(p, map_location='cpu', weights_only=False)['model']

def load_coco(m, size):
    m.load_state_dict(coco_weights(size))
    return m

def letterbox(im, size):
    r = min(size / im.shape[0], size / im.shape[1])
    out = np.full((size, size, 3), 114, np.uint8)
    s = cv2.resize(im, (max(1, int(im.shape[1] * r)), max(1, int(im.shape[0] * r))))
    out[:s.shape[0], :s.shape[1]] = s
    return out, r

@torch.no_grad()
def predict(m, ims, size, conf=.01, nms=.5):
    """For each picture: rows of [x1, y1, x2, y2, score, class], positions as parts of the picture (0 to 1)."""
    p = next(m.parameters())
    pairs = [letterbox(i, size) for i in ims]
    x = torch.from_numpy(np.stack([a for a, _ in pairs])).to(p.device).permute(0, 3, 1, 2).to(p.dtype)
    out = []
    for o, (_, r), im in zip(m(x).float(), pairs, ims):
        s, c = (o[:, 4:5] * o[:, 5:]).max(1)
        k = s > conf
        o, s, c = o[k], s[k], c[k]
        b = torch.cat([o[:, :2] - o[:, 2:4] / 2, o[:, :2] + o[:, 2:4] / 2], 1)
        k = batched_nms(b, s, c, nms)[:400]
        wh = torch.tensor([im.shape[1], im.shape[0]] * 2, device=b.device)
        out.append(torch.cat([(b[k] / r / wh).clamp(0, 1), s[k, None], c[k, None].float()], 1).cpu().numpy())
    return out

def overlap(a, b):
    w = np.clip(np.minimum(a[:, None, 2], b[None, :, 2]) - np.maximum(a[:, None, 0], b[None, :, 0]), 0, None)
    h = np.clip(np.minimum(a[:, None, 3], b[None, :, 3]) - np.maximum(a[:, None, 1], b[None, :, 1]), 0, None)
    area = lambda v: (v[:, 2] - v[:, 0]) * (v[:, 3] - v[:, 1])
    return w * h, area(a)[:, None], area(b)[None]

def iou(a, b):
    i, x, y = overlap(a, b)
    return i / (x + y - i).clip(1e-9)
