# Step 1: collect the photos, bring all labels to the same 9 classes, and save them in one fast file.
import os, sys, json, random, time, collections, urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pandas as pd, cv2, torch
from common import build, load_coco, predict, iou, overlap

cv2.setNumThreads(4)
SMOKE, T0 = os.environ.get('SMOKE') == '1', time.time()
def say(*a): print(f'[{(time.time() - T0) / 60:5.1f} min]', *a, flush=True)
random.seed(1); np.random.seed(1)
OUT, TMP = Path('/kaggle/working'), Path('/kaggle/tmp/green_signal')
(TMP / 'oi').mkdir(parents=True, exist_ok=True)
NAMES = ['bicycle', 'bus', 'car', 'donkey_cart', 'motorcycle', 'qingqi', 'auto_rickshaw', 'truck', 'ambulance']
ID = {n: i for i, n in enumerate(NAMES)}
COCO = {1: ID['bicycle'], 2: ID['car'], 3: ID['motorcycle'], 5: ID['bus'], 7: ID['truck']}
HEAVY = 99   # "heavy vehicle" in one set; later split into bus or truck

all_paths = [os.path.join(r, f) for d in os.environ['INPUTS'].split(':') for r, _, fs in os.walk(d) for f in fs]
say(len(all_paths), 'input files')
items = []   # [source, split, path, boxes]; a box is [class, x1, y1, x2, y2], positions as parts of the picture (0 to 1)

def yolo_label(path):
    rows = []
    for line in open(path):
        v = [float(x) for x in line.split()]
        if len(v) == 5: c, x, y, w, h = v
        elif len(v) > 6:   # an outline instead of a box
            xs, ys = v[1::2], v[2::2]
            c, x, y, w, h = v[0], (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(xs) - min(xs), max(ys) - min(ys)
        else: continue
        rows.append([int(c), x - w / 2, y - h / 2, x + w / 2, y + h / 2])
    return rows
def labels(paths):   # many at once, because Kaggle opens each small file slowly
    with ThreadPoolExecutor(32) as ex: return list(ex.map(lambda p: yolo_label(p) if os.path.exists(p) else [], paths))

# --- PK-Traffic-1280: Pakistani streets. Subset B (Karachi, Lahore, Rawalpindi drives) is only for the final test.
table = next(p for p in all_paths if 'pk-traffic' in p and p.endswith('metadata.csv'))
root = os.path.dirname(table)
meta = list(pd.read_csv(table).itertuples())
photos = [os.path.join(root, m.file_path) for m in meta]
for m, img, b in zip(meta, photos, labels([p.replace('/images/', '/labels_yolo/').rsplit('.', 1)[0] + '.txt' for p in photos])):
    split = 'test' if str(m.split).startswith('test') else 'val' if m.split == 'val' else 'train'
    items.append(['pk', split, img, b])
say('Pakistani street photos:', collections.Counter(i[1] for i in items), 'boxes', sum(len(i[3]) for i in items))

def roboflow(part):
    """These sets hold 3 changed copies of each picture. Returns {original name: [(split, picture, label)]}."""
    groups, here = collections.defaultdict(list), set(all_paths)
    for p in all_paths:
        if part in p and '/images/' in p and p.lower().endswith(('.jpg', '.png')):
            lab = p.replace('/images/', '/labels/').rsplit('.', 1)[0] + '.txt'
            if lab in here:
                groups[os.path.basename(p).split('.rf.')[0]].append((p.split('/images/')[0].rsplit('/', 1)[1], p, lab))
    return groups

# --- Second Pakistani set: car, emergency vehicle, heavy vehicle, motorcycle, qingqi, rickshaw.
VT = {0: ID['car'], 2: HEAVY, 3: ID['motorcycle'], 4: ID['qingqi'], 5: ID['auto_rickshaw']}
groups, emergency, rich, plain = roboflow('vehicletest2'), [], [], []
chosen = [random.choice(c) for c in groups.values()]
for (_, p, lab), b in zip(chosen, labels([c[2] for c in chosen])):
    if any(x[0] == 1 for x in b): emergency.append((p, b)); continue   # police and others together, so not usable as "ambulance"
    rows = [[VT[x[0]], *x[1:]] for x in b if x[0] in VT]
    if rows: (rich if any(r[0] in (ID['qingqi'], ID['auto_rickshaw']) for r in rows) else plain).append(['vt', 'train', p, rows])
random.shuffle(rich); random.shuffle(plain)
say('second Pakistani set:', len(groups), 'pictures;', len(emergency), 'with emergency vehicles left out;', len(rich), 'with rickshaw or qingqi;', len(plain), 'others')
items += rich[:4000] + plain[:700]

# --- Ambulances. Some copies are upside down, so the copy that a normal YOLO understands best is kept (below).
amb = roboflow('/ambulance')
say('ambulance pictures:', len(amb))

# --- Open Images: carts pulled by animals, and more ambulances.
BASE = 'https://storage.googleapis.com/openimages/'
desc = pd.read_csv(BASE + 'v5/class-descriptions-boxable.csv', header=None, names=['mid', 'name'])
mid = dict(zip(desc.name, desc.mid))
ANIMALS = {mid[a] for a in ('Horse', 'Donkey', 'Mule', 'Cattle', 'Ox', 'Bull') if a in mid}
CART, AMBU = mid['Cart'], mid['Ambulance']
OIMAP = {mid[k]: ID[v] for k, v in {'Bicycle': 'bicycle', 'Bus': 'bus', 'Car': 'car', 'Taxi': 'car', 'Motorcycle': 'motorcycle', 'Truck': 'truck', 'Ambulance': 'ambulance'}.items() if k in mid}

def with_animal(r, beasts):
    """One box around the cart and its animal together, as in the Pakistani set. None if no animal is next to the cart."""
    box, w = [r.XMin, r.YMin, r.XMax, r.YMax], r.XMax - r.XMin
    found = False
    for a in beasts:
        side = min(r.XMax + .15 * w, a.XMax) - max(r.XMin - .15 * w, a.XMin)
        tall = min(r.YMax, a.YMax) - max(r.YMin, a.YMin)
        if side > 0 and tall > .3 * (a.YMax - a.YMin):
            found, box = True, [min(box[0], a.XMin), min(box[1], a.YMin), max(box[2], a.XMax), max(box[3], a.YMax)]
    return [ID['donkey_cart'], *box] if found else None

def open_images(url, split):
    parts = []
    for ch in pd.read_csv(url, usecols=['ImageID', 'LabelName', 'XMin', 'XMax', 'YMin', 'YMax', 'IsGroupOf', 'IsDepiction'], chunksize=2_000_000):
        parts.append(ch[ch.LabelName.isin({CART, AMBU} | ANIMALS | set(OIMAP))])
        if SMOKE and split == 'train': break
    d = pd.concat(parts)
    has = lambda s: set(d[d.LabelName.isin(s)].ImageID)
    carts, ambs = has([CART]) & has(ANIMALS), has([AMBU])
    say('Open Images', split, '- animal carts:', len(carts), 'ambulances:', len(ambs))
    d, out = d[d.ImageID.isin(set(sorted(carts)[:2000]) | set(sorted(ambs)[:1200]))], []
    for i, q in d.groupby('ImageID'):
        if (q.IsDepiction == 1).any() or ((q.IsGroupOf == 1) & q.LabelName.isin([CART, AMBU])).any(): continue
        beasts, keep = [r for r in q.itertuples() if r.LabelName in ANIMALS], []
        for r in q.itertuples():
            if r.LabelName == CART: row = with_animal(r, beasts)
            elif r.LabelName in OIMAP: row = [OIMAP[r.LabelName], r.XMin, r.YMin, r.XMax, r.YMax]
            else: row = None
            if row and not (row[0] == ID['donkey_cart'] and any(k[0] == row[0] and iou(np.array([row[1:]]), np.array([k[1:]]))[0, 0] > .6 for k in keep)): keep.append(row)
        if any(r[0] in (ID['donkey_cart'], ID['ambulance']) for r in keep): out.append([i, split, keep])
    return out

oi = open_images(BASE + 'v5/validation-annotations-bbox.csv', 'val') + open_images(BASE + 'v5/test-annotations-bbox.csv', 'test') + open_images(BASE + 'v6/oidv6-train-annotations-bbox.csv', 'train')
def fetch(it):
    i, split, rows = it
    p = TMP / 'oi' / f'{i}.jpg'
    try:
        urllib.request.urlretrieve(f"https://open-images-dataset.s3.amazonaws.com/{'validation' if split == 'val' else split}/{i}.jpg", p)
        return ['oi', split, str(p), rows]
    except Exception: return None
if SMOKE: random.shuffle(oi); oi = oi[:150]
with ThreadPoolExecutor(32) as ex: got = [x for x in ex.map(fetch, oi) if x]
items += got
say('Open Images downloaded:', len(got), 'of', len(oi))

if SMOKE:
    by = collections.defaultdict(list)
    for it in items: by[it[0] + it[1]].append(it)
    items = [x for v in by.values() for x in random.sample(v, min(60, len(v)))]
    amb = dict(list(amb.items())[:60])

# --- A big ready-made YOLOX marks ordinary vehicles that these three sets left without a label.
teacher = load_coco(build('x', 80), 'x').cuda().eval().half()
def read(p):
    im = cv2.imread(p)
    return np.zeros((64, 64, 3), np.uint8) if im is None else im
def teach(paths):
    out = []
    with ThreadPoolExecutor(16) as ex:
        for k in range(0, len(paths), 8):
            out += predict(teacher, list(ex.map(read, paths[k:k + 8])), 640, conf=.3)
            if k % 1600 == 0: say('big YOLO looked at', k, 'of', len(paths))
    return out

flat, best = [(n, *c) for n, cs in amb.items() for c in cs], {}
for (n, split, p, lab), b, det in zip(flat, labels([f[3] for f in flat]), teach([f[2] for f in flat])):
    if not b: continue
    cars = det[np.isin(det[:, 5], [2, 5, 7])]
    score = float((iou(np.array([x[1:] for x in b]), cars[:, :4]) * cars[:, 4]).max()) if len(cars) else 0.
    if n not in best or score > best[n][0]: best[n] = (score, split, p, b)
keep = [['amb', {'valid': 'val'}.get(s, s), p, [[ID['ambulance'], *x[1:]] for x in b]] for score, s, p, b in best.values() if score > .35]
items += keep
say('ambulance pictures kept (right way up and clear):', len(keep), 'of', len(best))

todo, added, heavy = [i for i in items if i[0] != 'pk'], collections.Counter(), collections.Counter()
for it, det in zip(todo, teach([i[2] for i in todo])):
    gt = np.array([r[1:] for r in it[3]], float)
    for r in it[3]:
        if r[0] != HEAVY: continue
        big = det[np.isin(det[:, 5], [5, 7])]
        o = iou(np.array([r[1:]], float), big[:, :4])[0] if len(big) else np.zeros(0)
        r[0] = COCO[int(big[o.argmax(), 5])] if len(o) and o.max() > .4 else ID['truck']
        heavy[NAMES[r[0]]] += 1
    for d in det:
        if d[4] < .55 or int(d[5]) not in COCO: continue
        shared, a, b = overlap(gt, d[None, :4])
        if (shared / np.minimum(a, b).clip(1e-9)).max() < .45:
            it[3].append([COCO[int(d[5])], *map(float, d[:4])])
            added[it[0] + ' ' + NAMES[COCO[int(d[5])]]] += 1
say('heavy vehicles became', dict(heavy))
say('labels added by the big YOLO:', dict(added))
del teacher; torch.cuda.empty_cache()

# --- One fast file with all pictures. Pakistani pictures keep more detail because their vehicles are small.
random.shuffle(items)
def small(it):
    im = cv2.imread(it[2])
    if im is None: return None
    r = min(1, (1280 if it[0] == 'pk' else 640) / max(im.shape[:2]))
    return cv2.resize(im, None, fx=r, fy=r, interpolation=cv2.INTER_AREA) if r < 1 else im
index, off = [], 0
with open(TMP / 'pixels.bin', 'wb') as f, ThreadPoolExecutor(16) as ex:
    for k in range(0, len(items), 64):
        for it, im in zip(items[k:k + 64], ex.map(small, items[k:k + 64])):
            if im is None: continue
            h, w = im.shape[:2]
            boxes = [[r[0], max(0, r[1]) * w, max(0, r[2]) * h, min(1, r[3]) * w, min(1, r[4]) * h] for r in it[3]]
            index.append(dict(src=it[0], split=it[1], name=os.path.basename(it[2]), off=off, h=h, w=w, boxes=[b for b in boxes if b[3] - b[1] > 1 and b[4] - b[2] > 1]))
            f.write(im.tobytes()); off += im.nbytes
json.dump(dict(names=NAMES, items=index), open(TMP / 'index.json', 'w'))
counts = pd.DataFrame([dict(set=i['src'] + ' ' + i['split'], photos=1, **collections.Counter(NAMES[b[0]] for b in i['boxes'])) for i in index]).fillna(0).groupby('set').sum().astype(int)
say(f'{len(index)} pictures, {off / 1e9:.1f} GB\n' + counts.to_string())
counts.to_csv(OUT / 'data_table.csv')

# --- Pictures with their labels drawn, to check by eye.
def sheet(rows, name):
    cells = []
    for im, bs in rows:
        r, c = min(400 / im.shape[1], 300 / im.shape[0]), np.full((300, 400, 3), 40, np.uint8)
        s = cv2.resize(im, None, fx=r, fy=r)[:300, :400]
        c[:s.shape[0], :s.shape[1]] = s
        for b in bs:
            p = [int(v * r) for v in b[1:]]
            cv2.rectangle(c, p[:2], p[2:], (60, 230, 90), 1); cv2.putText(c, str(b[0]), (p[0], p[1] + 9), 0, .35, (0, 255, 255), 1)
        cells.append(c)
    cells += [np.zeros((300, 400, 3), np.uint8)] * (-len(cells) % 4)
    if cells: cv2.imwrite(str(OUT / name), np.vstack([np.hstack(cells[i:i + 4]) for i in range(0, len(cells), 4)]))
px = np.memmap(TMP / 'pixels.bin', np.uint8, 'r')
for src, want in [('pk', 3), ('vt', 5), ('vt', 6), ('amb', 8), ('oi', 3), ('oi', 8)]:
    rows = [(np.array(px[i['off']:i['off'] + i['h'] * i['w'] * 3]).reshape(i['h'], i['w'], 3), i['boxes']) for i in index if i['src'] == src and any(b[0] == want for b in i['boxes'])][:12]
    sheet(rows, f'labels_{src}_{NAMES[want]}.jpg')
rows = []
for p, bs in random.sample(emergency, min(12, len(emergency))):
    im = read(p); h, w = im.shape[:2]
    rows.append((im, [[b[0], b[1] * w, b[2] * h, b[3] * w, b[4] * h] for b in bs]))
sheet(rows, 'labels_emergency.jpg')
say('data ready')
