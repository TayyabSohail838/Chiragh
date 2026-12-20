# Round 2, step 1: add pictures from real traffic cameras (UVH-26, IISc Bengaluru, CC BY 4.0) and repair weak labels.
import os, json, time, random, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2, torch
from common import build, predict, overlap, iou

cv2.setNumThreads(1)
T0 = time.time()
def say(*a): print(f'[{(time.time() - T0) / 60:5.1f} min]', *a, flush=True)
TMP, OUT = '/kaggle/tmp/green_signal', '/kaggle/working'
D = json.load(open(f'{TMP}/index.json')); NAMES, ITEMS = D['names'], D['items']; ID = {n: i for i, n in enumerate(NAMES)}
end = max(i['off'] + i['h'] * i['w'] * 3 for i in ITEMS)
for i in ITEMS:   # the big YOLO called motorbike riders "bicycle" in this set
    if i['src'] == 'vt':
        for b in i['boxes']:
            if b[0] == ID['bicycle']: b[0] = ID['motorcycle']

# --- The model from round 1 knows rickshaws, so it can repair the sets where rickshaws and motorbikes had no label.
m = build('s', len(NAMES)); m.load_state_dict(torch.load(f'{OUT}/green_signal_s.pth', map_location='cpu')['model']); m.cuda().eval().half()
px = np.memmap(f'{TMP}/pixels.bin', np.uint8, 'r')
pic = lambda i: np.array(px[i['off']:i['off'] + i['h'] * i['w'] * 3]).reshape(i['h'], i['w'], 3)
fix, n = [i for i in ITEMS if i['split'] == 'train' and i['src'] != 'pk'], collections.Counter()
for k in range(0, len(fix), 16):
    for it, det in zip(fix[k:k + 16], predict(m, [pic(i) for i in fix[k:k + 16]], 640, conf=.6)):
        for d in det:
            c = int(d[5])
            if NAMES[c] not in ('auto_rickshaw', 'motorcycle', 'qingqi'): continue
            p = d[None, :4] * [it['w'], it['h'], it['w'], it['h']]
            g = np.array([b[1:] for b in it['boxes']], float).reshape(-1, 4)
            if len(g):
                o = iou(g, p)[:, 0]; j = int(o.argmax())
                if o[j] > .6:
                    if it['src'] == 'amb' and NAMES[c] != 'motorcycle' and NAMES[it['boxes'][j][0]] in ('truck', 'car', 'bus'): it['boxes'][j][0] = c; n['amb renamed to ' + NAMES[c]] += 1
                    continue
                s, a, b = overlap(g, p)
                if (s / np.minimum(a, b).clip(1e-9)).max() > .45: continue
            it['boxes'].append([c, *map(float, p[0])]); n[it['src'] + ' added ' + NAMES[c]] += 1
say('labels repaired:', dict(n)); del m; torch.cuda.empty_cache()

# --- Real traffic cameras.
BASE, API = 'https://huggingface.co/datasets/iisc-aim/UVH-26/resolve/main/', 'https://huggingface.co/api/datasets/iisc-aim/UVH-26/tree/main/'
MAP = {'Hatchback': 'car', 'Sedan': 'car', 'SUV': 'car', 'MUV': 'car', 'Van': 'car', 'Bus': 'bus', 'Mini-bus': 'bus', 'Tempo-traveller': 'bus', 'Truck': 'truck', 'LCV': 'truck', 'Three-wheeler': 'auto_rickshaw', 'Two-wheeler': 'motorcycle', 'Bicycle': 'bicycle'}
get = lambda u: json.load(urllib.request.urlopen(u, timeout=120))
rng, jobs = random.Random(4), []
for part, folders, take in (('Train', ('000', '001', '002'), 500), ('Val', ('000',), 300)):
    j = get(f'{BASE}UVH-26-{part}/UVH-26-MV-{part}.json')
    cat, ids, boxes = {c['id']: MAP.get(c['name']) for c in j['categories']}, {i['id']: i['file_name'] for i in j['images']}, collections.defaultdict(list)
    for a in j['annotations']:
        if cat[a['category_id']]: boxes[ids[a['image_id']]].append([ID[cat[a['category_id']]], *a['bbox']])
    for f in folders:
        files = [x['path'] for x in get(f'{API}UVH-26-{part}/data/{f}?limit=1000') if os.path.basename(x['path']) in boxes]
        for q, p in enumerate(rng.sample(files, min(take, len(files)))):
            jobs.append((p, 'train' if part == 'Train' else 'val' if q < 100 else 'test', boxes[os.path.basename(p)]))
say('camera pictures to get:', len(jobs))
def fetch(job):
    p, split, bs = job
    for _ in range(3):
        try:
            if time.time() - T0 > 270: return None
            im = cv2.imdecode(np.frombuffer(urllib.request.urlopen(BASE + p, timeout=40).read(), np.uint8), 1)
            r = 960 / im.shape[1]
            out = cv2.resize(im, None, fx=r, fy=r, interpolation=cv2.INTER_AREA)
            return out, split, os.path.basename(p), [[b[0], b[1] * r, b[2] * r, (b[1] + b[3]) * r, (b[2] + b[4]) * r] for b in bs]
        except Exception: time.sleep(1)
new, off = [], end
with open(f'{TMP}/pixels.bin', 'r+b') as f, ThreadPoolExecutor(48) as ex:
    f.truncate(end); f.seek(end)
    for x in ex.map(fetch, jobs):
        if x is None: continue
        im, split, name, bs = x
        f.write(im.tobytes()); new.append(dict(src='cam', split=split, name=name, off=off, h=im.shape[0], w=im.shape[1], boxes=bs)); off += im.nbytes
        if len(new) % 600 == 0: say(len(new), 'camera pictures ready')
json.dump(dict(names=NAMES, items=ITEMS + new), open(f'{TMP}/index2.json', 'w'))
count = collections.Counter(NAMES[b[0]] for i in new for b in i['boxes'])
say('camera pictures:', dict(collections.Counter(i['split'] for i in new)), 'vehicles:', dict(count))
px, cells = np.memmap(f'{TMP}/pixels.bin', np.uint8, 'r'), []
for i in new[:6]:
    im = pic(i)
    for b in i['boxes']: p = [int(v) for v in b[1:]]; cv2.rectangle(im, p[:2], p[2:], (60, 230, 90), 1); cv2.putText(im, str(b[0]), (p[0], p[1] + 10), 0, .4, (0, 255, 255), 1)
    cells.append(cv2.resize(im, (640, 360)))
if len(cells) == 6: cv2.imwrite(f'{OUT}/cameras.jpg', np.vstack([np.hstack(cells[:3]), np.hstack(cells[3:])]))
say('data ready')
