# Step 2: teach one YOLOX the 9 classes, then test it on photos it has never seen. Usage: python train.py tiny|s
import sys, os, json, time, math, copy, random
import numpy as np, cv2, torch
from common import build, coco_weights, load_coco, predict, iou

cv2.setNumThreads(0)
SIZE, SMOKE, MINUTES, T0 = sys.argv[1], os.environ.get('SMOKE') == '1', float(os.environ.get('MINUTES', 60)), time.time()
torch.backends.cudnn.benchmark = True; torch.manual_seed(3)
def say(*a): print(f'{SIZE:4s} [{(time.time() - T0) / 60:5.1f} min]', *a, flush=True)
TMP, OUT = '/kaggle/tmp/green_signal', '/kaggle/working'
R2 = os.environ.get('ROUND') == '2'   # round 2 continues from round 1, with pictures from real traffic cameras
TAG = f'{SIZE}_r2' if R2 else SIZE
D = json.load(open(f"{TMP}/{'index2' if R2 else 'index'}.json"))
NAMES, ITEMS, NC = D['names'], D['items'], len(D['names'])
# In the second Pakistani set the big YOLO called motorbike riders seen from above "bicycle". We saw this on the label sheets.
for i in ITEMS:
    if i['src'] == 'vt':
        for b in i['boxes']:
            if NAMES[b[0]] == 'bicycle': b[0] = NAMES.index('motorcycle')
PX = np.memmap(f'{TMP}/pixels.bin', np.uint8, 'r')
def pixels(i): return np.array(PX[i['off']:i['off'] + i['h'] * i['w'] * 3]).reshape(i['h'], i['w'], 3)
TRAIN = [i for i in ITEMS if i['split'] == 'train']
RES, BATCH, TOTAL = 640, 16, 400 if SMOKE else 600_000

# Rare vehicles are shown more often. Pakistani street photos count three times.
freq = np.array([sum(any(b[0] == c for b in i['boxes']) for i in TRAIN) for c in range(NC)]) / len(TRAIN)
boost = np.sqrt(.25 / np.clip(freq, 1e-3, .25))
W = np.array([max([boost[b[0]] for b in i['boxes']] or [.5]) * (3 if i['src'] == 'pk' else 1) for i in TRAIN])
CUM = np.cumsum(W / W.sum())

def tile(i, tw, th, lo, hi):
    im, bx = pixels(i), np.array(i['boxes'], np.float32).reshape(-1, 5)
    h, w = im.shape[:2]
    r = min(RES / w, RES / h) * math.exp(random.uniform(math.log(lo), math.log(hi)))
    ox, oy = (random.uniform(min(0, t - s * r), max(0, t - s * r)) for t, s in ((tw, w), (th, h)))
    out = cv2.warpAffine(im, np.float32([[r, 0, ox], [0, r, oy]]), (tw, th), borderValue=(114,) * 3, flags=cv2.INTER_AREA if r < 1 else cv2.INTER_LINEAR)
    b = bx.copy(); b[:, 1::2] = bx[:, 1::2] * r + ox; b[:, 2::2] = bx[:, 2::2] * r + oy
    c = b.copy(); c[:, 1::2] = c[:, 1::2].clip(0, tw); c[:, 2::2] = c[:, 2::2].clip(0, th)
    size = lambda v: (v[:, 3] - v[:, 1]) * (v[:, 4] - v[:, 2])
    return out, c[(size(c) > .35 * size(b)) & (c[:, 3] - c[:, 1] > 4) & (c[:, 4] - c[:, 2] > 4)]

class Data(torch.utils.data.Dataset):
    def __len__(self): return TOTAL
    def __getitem__(self, _):
        pick = lambda: TRAIN[min(len(TRAIN) - 1, int(np.searchsorted(CUM, random.random())))]
        if random.random() < .55:   # four photos in one
            im = np.full((RES, RES, 3), 114, np.uint8)
            cx, cy = (int(RES * random.uniform(.3, .7)) for _ in 'xy')
            parts = []
            for x, y, w, h in ((0, 0, cx, cy), (cx, 0, RES - cx, cy), (0, cy, cx, RES - cy), (cx, cy, RES - cx, RES - cy)):
                t, b = tile(pick(), w, h, .5, 1.4)
                im[y:y + h, x:x + w] = t; b[:, 1::2] += x; b[:, 2::2] += y; parts.append(b)
            b = np.concatenate(parts)
        else: im, b = tile(pick(), RES, RES, .7, 1.9)
        if random.random() < .5: im = im[:, ::-1].copy(); b[:, [1, 3]] = RES - b[:, [3, 1]]
        hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32)
        hsv[..., 0] = (hsv[..., 0] + random.uniform(-4, 4)) % 180
        hsv[..., 1:] *= [random.uniform(.6, 1.4), random.uniform(.6, 1.35)]
        im = cv2.cvtColor(hsv.clip(0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
        u = random.random()   # night, fog and blur, so the model is ready for bad weather
        if u < .12: im = (im.astype(np.float32) * random.uniform(.25, .6) + np.random.normal(0, random.uniform(2, 10), im.shape)).clip(0, 255).astype(np.uint8)
        elif u < .22: k = random.uniform(.25, .6); im = (im * (1 - k) + 205 * k).astype(np.uint8)
        elif u < .3: im = cv2.GaussianBlur(im, (0, 0), random.uniform(.6, 1.8))
        y, b = np.zeros((250, 5), np.float32), b[np.random.permutation(len(b))[:250]]
        y[:len(b)] = np.stack([b[:, 0], (b[:, 1] + b[:, 3]) / 2, (b[:, 2] + b[:, 4]) / 2, b[:, 3] - b[:, 1], b[:, 4] - b[:, 2]], 1)
        return torch.from_numpy(im.transpose(2, 0, 1).copy()), torch.from_numpy(y)
def seed(_):
    s = torch.initial_seed() % 2 ** 31
    random.seed(s); np.random.seed(s); cv2.setNumThreads(0)

def detect(m, items, size, to=None):
    out = []
    for k in range(0, len(items), 16):
        ims = [pixels(i) for i in items[k:k + 16]]
        for d, im in zip(predict(m, ims, size), ims):
            d[:, [0, 2]] *= im.shape[1]; d[:, [1, 3]] *= im.shape[0]
            if to:
                d = d[np.array([int(c) in to for c in d[:, 5]], bool)]
                d[:, 5] = [to[int(c)] for c in d[:, 5]]
            out.append(d)
    return out

def score(items, dets, at=None):
    """For each class: AP50, and how many were found (recall) and how many answers were right (precision) at one confidence."""
    res = {}
    for c in range(NC):
        n, hits = 0, []
        for i, d in zip(items, dets):
            g = np.array([b[1:] for b in i['boxes'] if b[0] == c], np.float32).reshape(-1, 4)
            p = d[d[:, 5] == c]; p = p[np.argsort(-p[:, 4])]
            n += len(g); used = set()
            o = iou(p[:, :4], g) if len(g) and len(p) else None
            for j in range(len(p)):
                k = -1
                for q in (np.argsort(-o[j]) if o is not None else ()):
                    if o[j, q] < .5: break
                    if q not in used: k = q; break
                if k >= 0: used.add(k)
                hits.append((float(p[j, 4]), k >= 0))
        if not n: continue
        if not hits: res[NAMES[c]] = dict(real=n, ap50=0, conf=.5, precision=0, recall=0); continue
        hits.sort(key=lambda x: -x[0])
        s, t = np.array([h[0] for h in hits]), np.cumsum([h[1] for h in hits])
        rec, pre = t / n, t / np.arange(1, len(hits) + 1)
        ap = float(np.sum(np.diff(np.r_[0, rec]) * np.maximum.accumulate(pre[::-1])[::-1]))
        f1 = 2 * pre * rec / (pre + rec + 1e-9)
        cut = float(s[f1.argmax()]) if at is None else at.get(NAMES[c], .4)
        k = int((s >= cut).sum())
        res[NAMES[c]] = dict(real=n, ap50=round(ap, 3), conf=round(cut, 3), precision=round(float(pre[k - 1]), 3) if k else 0, recall=round(float(rec[k - 1]), 3) if k else 0)
    return res
short = lambda r: ' '.join(f"{k}:{v['ap50']:.2f}" for k, v in r.items())
mean = lambda r: float(np.mean([v['ap50'] for v in r.values()]))

if __name__ == '__main__':
    pick = lambda split, *srcs: [i for i in ITEMS if i['split'] == split and i['src'] in srcs]
    holds = lambda items, c: [i for i in items if any(b[0] == NAMES.index(c) for b in i['boxes'])]
    VAL, TEST, CAM = pick('val', 'pk', 'amb', 'oi', 'cam'), pick('test', 'pk'), pick('test', 'cam')
    TEST_AMB, TEST_CART = holds(pick('test', 'amb', 'oi'), 'ambulance'), holds(pick('test', 'oi'), 'donkey_cart')
    say('train', len(TRAIN), 'val', len(VAL), 'test', len(TEST), 'ambulance test', len(TEST_AMB), 'cart test', len(TEST_CART))

    m, sd = build(SIZE, NC), coco_weights(SIZE)
    near = [1, 5, 2, 7, 3, 3, 7, 7, 7]   # start each class from the most similar one the ready-made model knows
    for k in list(sd):
        if 'cls_preds' in k: sd[k] = sd[k][near].clone()
    if R2: sd = torch.load(f'{OUT}/green_signal_{SIZE}.pth', map_location='cpu')['model']
    m.load_state_dict(sd); m.cuda().train()
    ema = copy.deepcopy(m).eval()
    for p in ema.parameters(): p.requires_grad_(False)
    norm = [p for x in m.modules() if isinstance(x, torch.nn.BatchNorm2d) for p in x.parameters()]
    ids = {id(p) for p in norm}
    bias = [p for n, p in m.named_parameters() if n.endswith('bias') and id(p) not in ids]
    ids |= {id(p) for p in bias}
    LR = .0018 if R2 else .0035
    opt = torch.optim.SGD([dict(params=norm), dict(params=bias), dict(params=[p for p in m.parameters() if id(p) not in ids], weight_decay=5e-4)], lr=LR, momentum=.9, nesterov=True)
    scaler = torch.amp.GradScaler('cuda')
    load = torch.utils.data.DataLoader(Data(), BATCH, num_workers=2, pin_memory=True, drop_last=True, worker_init_fn=seed, prefetch_factor=6)
    start, seen, res, run, best, nextval = time.time(), 0, RES, [], (-1, None), .25
    if R2:   # keep round 1 if round 2 does not beat it
        r = score(VAL, detect(ema, VAL, 640)); best = (mean(r), copy.deepcopy(ema.state_dict())); say(f'VAL before round 2 {best[0]:.3f} |', short(r))
        before = copy.deepcopy(ema); start = time.time()
    for it, (x, y) in enumerate(load):
        prog = it / (TOTAL // BATCH) if SMOKE else (time.time() - start) / 60 / MINUTES
        if prog >= 1: break
        for g in opt.param_groups: g['lr'] = LR * min(1, (it + 1) / 400) * (.04 + .96 * .5 * (1 + math.cos(math.pi * prog)))
        if it % 10 == 0: res = random.choice([512, 576, 640, 640, 704]) if prog < .9 else RES
        x, y = x.cuda(non_blocking=True).float(), y.cuda(non_blocking=True)
        if res != RES:
            x = torch.nn.functional.interpolate(x, (res, res), mode='bilinear', align_corners=False)
            y[..., 1:] *= res / RES
        with torch.amp.autocast('cuda'): loss = m(x, y)['total_loss']
        opt.zero_grad(); scaler.scale(loss).backward(); scaler.unscale_(opt)
        torch.nn.utils.clip_grad_norm_(m.parameters(), 35)
        scaler.step(opt); scaler.update()
        seen += BATCH; run.append(loss.item())
        with torch.no_grad():
            d = .9998 * (1 - math.exp(-(it + 1) / 1000))
            for a, b in zip(ema.state_dict().values(), m.state_dict().values()):
                if a.dtype.is_floating_point: a.mul_(d).add_(b.detach(), alpha=1 - d)
                else: a.copy_(b)
        if it % (5 if SMOKE else 200) == 0: say(f'progress {prog:.0%} seen {seen} loss {np.mean(run[-200:]):.2f} speed {seen / (time.time() - start):.0f} photos/s')
        if prog >= nextval:
            r = score(VAL, detect(ema, VAL, 640)); nextval += .25 if R2 else .15
            say(f'VAL mean AP50 {mean(r):.3f} |', short(r))
            if mean(r) > best[0]: best = (mean(r), copy.deepcopy(ema.state_dict()))
    minutes = round((time.time() - start) / 60, 1)
    r = score(VAL, detect(ema, VAL, 640)); say(f'VAL at the end {mean(r):.3f} |', short(r))
    if mean(r) < best[0]: ema.load_state_dict(best[1]); r = score(VAL, detect(ema, VAL, 640)); say('went back to the best version', round(best[0], 3))

    # The confidence limits come from VAL. The TEST photos are only used here, once.
    cuts = {k: v['conf'] for k, v in r.items()}
    report = dict(model=f'yolox_{SIZE}', classes=NAMES, photos_trained_on=len(TRAIN), photos_seen=seen, minutes=minutes, round=2 if R2 else 1, val=r, conf=cuts)
    base, to = load_coco(build(SIZE, 80), SIZE).cuda().eval(), {1: 0, 2: 2, 3: 4, 5: 1, 7: 7}
    for res in (640, 416):
        dets = detect(ema, TEST, res)
        report[f'test_pk_{res}'] = score(TEST, dets, cuts)
        report[f'ready_made_{res}'] = score(TEST, detect(base, TEST, res, to))
        real = [len(i['boxes']) for i in TEST]; found = [sum(x[4] >= cuts.get(NAMES[int(x[5])], .4) for x in d) for d in dets]
        report[f'count_{res}'] = dict(real_per_photo=round(float(np.mean(real)), 2), found_per_photo=round(float(np.mean(found)), 2), wrong_by=round(float(np.mean(np.abs(np.subtract(real, found)))), 2))
        for k in (f'test_pk_{res}', f'ready_made_{res}', f'count_{res}'): say(k, json.dumps(report[k]))
        for nm, s in (('ambulance', TEST_AMB), ('donkey_cart', TEST_CART)):
            if s: report[f'test_{nm}_{res}'] = dict(photos=len(s), **score(s, detect(ema, s, res), cuts).get(nm, {})); say(f'test {nm} {res}:', report[f'test_{nm}_{res}'])

    if CAM:
        for res in (640, 416):
            for k, net, t in (('cameras_ready_made', base, to), ('cameras_round1', before, None), ('cameras_round2', ema, None)):
                report[f'{k}_{res}'] = score(CAM, detect(net, CAM, res, t), None if net is base else cuts); say(f'{k}_{res}', f"{mean(report[f'{k}_{res}']):.3f} |", short(report[f'{k}_{res}']))

    rows = []
    for i in random.Random(5).sample(TEST, min(8, len(TEST))) + TEST_CART[:2] + TEST_AMB[:2] + CAM[:3]:
        im = pixels(i)
        for x in detect(ema, [i], 640)[0]:
            n, p = NAMES[int(x[5])], [int(v) for v in x[:4]]
            if x[4] >= cuts.get(n, .4): cv2.rectangle(im, p[:2], p[2:], (90, 230, 60), 2); cv2.putText(im, n, (p[0], max(12, p[1] - 3)), 0, .5, (0, 255, 255), 1)
        r_, c = min(640 / im.shape[1], 400 / im.shape[0]), np.zeros((400, 640, 3), np.uint8)
        s = cv2.resize(im, None, fx=r_, fy=r_)[:400, :640]; c[:s.shape[0], :s.shape[1]] = s; rows.append(c)
    rows += [np.zeros((400, 640, 3), np.uint8)] * (-len(rows) % 3)
    cv2.imwrite(f'{OUT}/seen_by_{TAG}.jpg', np.vstack([np.hstack(rows[i:i + 3]) for i in range(0, len(rows), 3)]))

    # Save for the web page. Same layout as the ready-made YOLOX files, only with 9 classes.
    import onnxruntime as ort
    ema.cpu().float().eval(); torch.save({'model': ema.state_dict(), 'names': NAMES}, f'{OUT}/green_signal_{TAG}.pth')
    json.dump(report, open(f'{OUT}/report_{TAG}.json', 'w'), indent=1)
    ema.head.decode_in_inference = False
    for res in (416, 640):
        f, x = f'{OUT}/green_signal_{TAG}_{res}.onnx', torch.rand(1, 3, res, res) * 255
        torch.onnx.export(ema, x, f, input_names=['images'], output_names=['output'], opset_version=13, do_constant_folding=True, dynamo=False)
        a = ort.InferenceSession(f, providers=['CPUExecutionProvider']).run(None, {'images': x.numpy()})[0]
        with torch.no_grad(): say(os.path.basename(f), a.shape, 'difference from the trained model', float(np.abs(a - ema(x).numpy()).max()))
    say('REPORT', json.dumps(report)); say('FINISHED')
