# %% [markdown]
# # Diabetic eye disease screening: refer / don't refer / retake photo
# **Research demo. Not a medical device and not tested on real patients.**
#
# - Trains on DDR (China, non-commercial licence). Grade 5 means "ungradable" and teaches the photo quality check.
# - With EXTRA = True it also trains on DeepDRiD (CC BY-SA 4.0), SUSTech-SYSU and Paraguay (both CC BY 4.0), and on APTOS 2019 if you attach it.
# - Tests on IDRiD (India, CC BY 4.0), which the model never sees during training or tuning.
# - Refer = moderate disease or worse (grade 2-4).
#
# This file is the source. `node training/to_notebook.mjs` turns it into the Kaggle notebook.

# %%
import os, sys, json, math, random, time, hashlib, subprocess, warnings
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import numpy as np, pandas as pd, cv2, torch, torch.nn as nn, torch.nn.functional as F
import timm
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.metrics import roc_auc_score
warnings.filterwarnings('ignore')
cv2.setNumThreads(1)

SEED, SIZE, EPOCHS, BATCH, LR = 42, 512, 16, 32, 4e-4
BACKBONE = 'efficientnet_b3.ra2_in1k'
EXTRA = True   # False = DDR only, to measure how much the extra datasets help
VERSION = 'dr-multi-b3-v2' if EXTRA else 'dr-ddr-b3-v1'
SMOKE = False  # True = rehearsal on a few photos, to find bugs in minutes. Its results mean nothing.
if SMOKE: EPOCHS, VERSION = 1, 'rehearsal-do-not-use'
OUT = Path('/kaggle/working'); CACHE = Path('/kaggle/tmp/cache'); CACHE.mkdir(parents=True, exist_ok=True)
random.seed(SEED); np.random.seed(SEED); torch.manual_seed(SEED)
DEVICE = 'cuda' if torch.cuda.is_available() else 'cpu'
print('torch', torch.__version__, 'timm', timm.__version__, 'gpus', torch.cuda.device_count())
assert DEVICE == 'cuda', 'Turn on the GPU accelerator first'

# %% [markdown]
# ## 1. Find the images and labels

# %%
INPUT = Path('/kaggle/input')
IMG_EXT = {'.jpg', '.jpeg', '.png', '.tif', '.tiff'}
all_files = [Path(r) / f for r, _, fs in os.walk(INPUT) for f in fs]
print(len(all_files), 'files')

grading = sorted({p for f in all_files for p in f.parents if p.name == 'DR_grading'})
print('DDR folders:', grading)
DDR = grading[0]
images = {}
for f in all_files:
    if DDR in f.parents and f.suffix.lower() in IMG_EXT: images[f.name] = f
rows = []
for f in sorted(p for p in all_files if DDR in p.parents and p.suffix == '.txt'):
    n = 0
    for line in f.read_text().splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[0] in images:
            rows.append((parts[0], int(parts[-1]), f.stem)); n += 1
    print(f.name, n, 'labelled images')
ddr = pd.DataFrame(rows, columns=['name', 'grade', 'official_split']).drop_duplicates('name')
ddr['path'] = ddr.name.map(lambda n: str(images[n]))
print(ddr.name.head(8).tolist())
print(ddr.grade.value_counts().sort_index())
assert len(ddr) > 10000 and set(ddr.grade) <= set(range(6)), 'Unexpected DDR layout'

# %%
idr = []
for c in [f for f in all_files if f.suffix == '.csv' and 'Disease Grading' in f.name]:
    part = 'Testing' if 'Testing' in c.name else 'Training'
    t = pd.read_csv(c); t.columns = [x.strip() for x in t.columns]
    files = {f.stem: f for f in all_files if f.suffix.lower() == '.jpg' and f'{part} Set' in str(f).replace('%20', ' ')
             and 'Grading' in str(f).replace('%20', ' ')}
    for _, r in t.dropna(subset=['Image name']).iterrows():
        if r['Image name'] in files:
            idr.append((f"{part}_{r['Image name']}", int(r['Retinopathy grade']), int(r['Risk of macular edema']), str(files[r['Image name']])))
idrid = pd.DataFrame(idr, columns=['name', 'grade', 'dme', 'path']).drop_duplicates('name').reset_index(drop=True)
print(len(idrid), 'IDRiD images'); print(idrid.grade.value_counts().sort_index())
assert len(idrid) > 400, 'Unexpected IDRiD layout'

# %% [markdown]
# ### Extra training photos
# These sets have no reliable patient IDs (or come from one hospital), so they are used for training only, never for testing.

# %%
import shutil, zipfile
DL = Path('/kaggle/tmp/dl'); DL.mkdir(parents=True, exist_ok=True)
def download(name, url, n_bytes, marker):
    """Returns the folder of a photo set: attached to the notebook (found by its marker file), or downloaded. None if the website refuses."""
    if any(f.name == marker for f in all_files): print(name, 'is attached'); return INPUT
    folder, z = DL / name, DL / f'{name}.zip'
    try: subprocess.run(['curl', '-sSL', '--fail', '--retry', '4', '-o', str(z), url], check=True)
    except subprocess.CalledProcessError as e: print(f'*** SKIPPED {name}: download refused (curl code {e.returncode}) ***'); return None
    assert z.stat().st_size > n_bytes, f'{name}: download too small'
    with zipfile.ZipFile(z) as f: f.extractall(folder)
    z.unlink(); return folder

extra = []
def add(source, items):
    d = pd.DataFrame(items, columns=['name', 'grade', 'path']).drop_duplicates('name'); d['source'] = source
    print(source, len(d), d.grade.value_counts().sort_index().to_dict()); assert len(d) > 0 and set(d.grade) <= set(range(6)); extra.append(d)

if EXTRA:
    if root := download('sustech', 'https://ndownloader.figshare.com/files/25320596', 4e8, 'drLabels.csv'):
        t = pd.read_csv(next(root.rglob('drLabels.csv'))); pics = {f.name: f for f in root.rglob('originalImages/*.jpg')}
        col = [c for c in t.columns if 'International' in c][0]
        # 13 photos were regraded by the authors; DR_grade 5 in the first file marks them.
        fixed = pd.read_csv(next(root.rglob('c5_DR_reclassified.csv'))).set_index('Fundus_images'); fcol = [c for c in fixed.columns if 'International' in c][0]
        grade = {n: int(fixed[fcol].get(n, g)) for n, g in zip(t.Fundus_images, t[col])}
        add('SUSTech-SYSU', [('sus_' + n, g, str(pics[n])) for n, g in grade.items() if n in pics and g <= 4])

    if root := download('paraguay', 'https://zenodo.org/api/records/4891308/files/Dataset%20from%20fundus%20images%20for%20the%20study%20of%20diabetic%20retinopathy_V03.zip/content', 1.4e9, 'paraguay-marker'):
        to_grade = {'1': 0, '2': 1, '3': 2, '4': 3, '5': 3, '6': 4, '7': 4}
        add('Paraguay', [(f'par_{f.parent.name[0]}_{f.name}', to_grade[f.parent.name[0]], str(f)) for f in root.rglob('*') if f.suffix.lower() in IMG_EXT and f.parent.name[0] in to_grade])

    if root := download('deepdrid', 'https://codeload.github.com/deepdrdoc/DeepDRiD/zip/refs/heads/master', 1e9, 'regular-fundus-training.csv'):
        pics = {f.stem: f for f in root.rglob('*.jpg') if 'regular_fundus_images' in str(f)}; got = {}
        for c in [next(root.rglob('regular-fundus-training.csv')), next(root.rglob('regular-fundus-validation.csv'))]:
            for _, r in pd.read_csv(c).iterrows():
                v = r['left_eye_DR_Level'] if '_l' in r['image_id'] else r['right_eye_DR_Level']
                if pd.notna(v): got[r['image_id']] = int(v)
        try:
            x = pd.read_excel(next(root.rglob('Challenge1_labels.xlsx'))); a, b = [c for c in x.columns if 'image' in c.lower()][0], [c for c in x.columns if 'dr' in c.lower()][0]
            got.update({str(i): int(g) for i, g in zip(x[a], x[b]) if pd.notna(g)})
        except Exception as e: print('DeepDRiD evaluation labels skipped:', repr(e))
        add('DeepDRiD', [('dee_' + i, g, str(pics[i])) for i, g in got.items() if i in pics and 0 <= g <= 5])

    ap = [f for f in all_files if f.name == 'train.csv' and 'aptos' in str(f).lower()]
    if ap:
        pics = {f.stem: f for f in all_files if f.parent.name == 'train_images' and 'aptos' in str(f).lower()}
        add('APTOS 2019', [('apt_' + i, int(g), str(pics[i])) for i, g in pd.read_csv(ap[0])[['id_code', 'diagnosis']].values if i in pics])
    else: print('APTOS 2019 is not attached (join the competition first, then add it as an input)')
extra = pd.concat(extra, ignore_index=True) if extra else pd.DataFrame(columns=['name', 'grade', 'path', 'source'])
print('extra photos:', len(extra))

# %%
if SMOKE:
    if len(extra): extra = extra.groupby('source').sample(40, random_state=SEED).reset_index(drop=True)
    ddr = ddr.groupby('grade').sample(120, random_state=SEED).reset_index(drop=True)
    idrid = idrid.groupby('grade').sample(12, random_state=SEED).reset_index(drop=True)

# %% [markdown]
# ## 2. Prepare every photo the same way
# The backend (`backend/src/vision.ts`) must follow exactly these steps: shrink, crop the black border, pad to a square, resize.

# %%
def prepare(img, size=SIZE):
    """RGB uint8 -> square RGB uint8. Keep in step with backend/src/vision.ts."""
    h, w = img.shape[:2]
    s = 1024 / max(h, w)
    if s < 1: img = cv2.resize(img, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA)
    bright = img.max(axis=2) > 20
    ys = np.where(bright.mean(axis=1) > 0.02)[0]; xs = np.where(bright.mean(axis=0) > 0.02)[0]
    if len(ys) > 50 and len(xs) > 50: img = img[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]
    h, w = img.shape[:2]; m = max(h, w)
    sq = np.zeros((m, m, 3), np.uint8); y, x = (m - h) // 2, (m - w) // 2
    sq[y:y + h, x:x + w] = img
    return cv2.resize(sq, (size, size), interpolation=cv2.INTER_AREA if m > size else cv2.INTER_LINEAR)

def work(a):
    src, dst = a
    img = cv2.imread(src, cv2.IMREAD_COLOR)
    if img is None: return dst, None
    img = prepare(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    cv2.imwrite(dst, cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 95])
    g = cv2.resize(cv2.cvtColor(img, cv2.COLOR_RGB2GRAY), (17, 16), interpolation=cv2.INTER_AREA)
    return dst, hashlib.md5(np.packbits(g[:, 1:] > g[:, :-1]).tobytes()).hexdigest()

t0 = time.time()
for df, tag in [(ddr, 'ddr'), (idrid, 'idrid'), (extra, 'extra')]:
    if not len(df): continue
    (CACHE / tag).mkdir(exist_ok=True)
    df['cached'] = [str(CACHE / tag / (Path(n).stem + '.jpg')) for n in df.name]
    with ProcessPoolExecutor(os.cpu_count()) as ex:
        res = dict(ex.map(work, zip(df.path, df.cached), chunksize=16))
    df['phash'] = df.cached.map(res)
    print(tag, 'unreadable files:', int(df.phash.isna().sum()), f'{time.time() - t0:.0f}s')
ddr = ddr.dropna(subset=['phash']).reset_index(drop=True); idrid = idrid.dropna(subset=['phash']).reset_index(drop=True)
if len(extra): extra = extra.dropna(subset=['phash']).reset_index(drop=True)

# %% [markdown]
# ## 3. Split by patient, not by photo
# DDR does not publish patient IDs, so we work them out from file names: names like `007-0001-000.jpg` share the first two parts,
# and time-named photos taken within 2 minutes go together. Look-alike photos are also kept together. This is careful, not perfect.

# %%
import re
from datetime import datetime
stems = ddr.name.map(lambda n: Path(n).stem)
print('name patterns:', stems.map(lambda s: re.sub(r'\d', '9', s)).value_counts().head(8).to_dict())
timed = stems.str.fullmatch(r'20\d{12,15}')
ddr['group'] = stems.map(lambda s: '-'.join(s.split('-')[:2]))
# Files named by time: photos taken within 2 minutes of each other are treated as one patient.
last, gid = None, 0
for i in stems[timed].sort_values().index:
    t = datetime.strptime(stems[i][:14], '%Y%m%d%H%M%S')
    if last is None or (t - last).total_seconds() > 120: gid += 1
    ddr.loc[i, 'group'] = f'time{gid}'; last = t
print('time-named photos', int(timed.sum()), 'in', gid, 'groups')
common = ddr.phash.value_counts(); ddr.loc[ddr.phash.map(common) > 10, 'phash'] = ddr.name  # blank photos all look alike
parent = {}
def find(a):
    parent.setdefault(a, a)
    while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
    return a
for g, p in zip(ddr.group, ddr.phash): parent[find('g' + g)] = find('p' + p)
ddr['group'] = [find('g' + g) for g in ddr.group]
print('photos', len(ddr), 'groups', ddr.group.nunique(), 'largest group', ddr.group.value_counts().iloc[0])
# Too few groups, or one giant group, would mean the rule above is wrong. (DDR reports 9,598 patients.)
# A large group is only over-careful: it cannot put one patient on both sides of the split.
if not SMOKE: assert ddr.group.nunique() > 8000 and ddr.group.value_counts().iloc[0] < .08 * len(ddr), 'Grouping looks wrong'

def carve(df, folds):
    a, b = next(StratifiedGroupKFold(folds, shuffle=True, random_state=SEED).split(df, df.grade, df.group))
    return df.iloc[a].reset_index(drop=True), df.iloc[b].reset_index(drop=True)
rest, test = carve(ddr, 5); train, val = carve(rest, 6)
assert not (set(train.group) & set(val.group) or set(train.group) & set(test.group) or set(val.group) & set(test.group))
if len(extra): train = pd.concat([train, extra.assign(group=extra.name)], ignore_index=True)
before = len(train); train = train[~train.phash.isin(set(idrid.phash) | set(val.phash) | set(test.phash))].reset_index(drop=True)
print('removed look-alikes of photos used for tuning or testing:', before - len(train))
for n, d in [('train', train), ('val', val), ('test', test), ('external', idrid)]: print(n, len(d), d.grade.value_counts().sort_index().to_dict())

# %% [markdown]
# ## 4. Make training photos look like field photos

# %%
def field_damage(img, rng, strength=1.0):
    """Blur, glare, darkness, colour shift, low detail and compression, as from a handheld camera."""
    n = img.shape[0]; x = img.astype(np.float32)
    if rng.random() < .5 * strength: x = cv2.GaussianBlur(x, (0, 0), rng.uniform(.5, 2.5))
    if rng.random() < .35 * strength:
        k = int(rng.integers(n // 4, int(n * .8))); x = cv2.resize(cv2.resize(x, (k, k), interpolation=cv2.INTER_AREA), (n, n))
    if rng.random() < .35 * strength:
        yy, xx = np.mgrid[:n, :n].astype(np.float32); cy, cx = rng.uniform(.1, .9, 2) * n; r = rng.uniform(.05, .25) * n
        x += (np.exp(-((yy - cy) ** 2 + (xx - cx) ** 2) / (2 * r * r)) * rng.uniform(40, 150))[..., None] * (img.max(axis=2, keepdims=True) > 20)
    if rng.random() < .5 * strength: x = x * rng.uniform(.85, 1.15, 3).astype(np.float32)
    if rng.random() < .3 * strength: x += rng.normal(0, rng.uniform(2, 10), x.shape).astype(np.float32)
    x = np.clip(x, 0, 255).astype(np.uint8)
    if rng.random() < .4 * strength:
        x = cv2.imdecode(cv2.imencode('.jpg', x, [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(30, 85))])[1], 1)
    return x

def augment(img, rng):
    if rng.random() < .5: img = img[:, ::-1]
    if rng.random() < .5: img = img[::-1]
    n = img.shape[0]
    M = cv2.getRotationMatrix2D((n / 2, n / 2), rng.uniform(-180, 180), rng.uniform(.9, 1.2))
    M[:, 2] += rng.uniform(-.05, .05, 2) * n
    img = cv2.warpAffine(np.ascontiguousarray(img), M, (n, n), flags=cv2.INTER_LINEAR)
    x = img.astype(np.float32) / 255
    x = np.clip(x, 1e-4, 1) ** rng.uniform(.7, 1.4)
    x = (x - x.mean()) * rng.uniform(.8, 1.25) + x.mean() * rng.uniform(.75, 1.25)
    return field_damage((np.clip(x, 0, 1) * 255).astype(np.uint8), rng)

class Eyes(torch.utils.data.Dataset):
    def __init__(s, df, mode='eval'): s.p, s.g, s.mode = df.cached.tolist(), df.grade.tolist(), mode
    def __len__(s): return len(s.p)
    def __getitem__(s, i):
        img = cv2.cvtColor(cv2.imread(s.p[i]), cv2.COLOR_BGR2RGB)
        if s.mode == 'train': img = augment(img, np.random.default_rng(torch.randint(0, 2**31, (1,)).item()))
        if s.mode == 'stress': img = field_damage(img, np.random.default_rng(SEED + i), 1.6)
        return torch.from_numpy(np.ascontiguousarray(img)).permute(2, 0, 1), s.g[i]

def loader(df, mode): return torch.utils.data.DataLoader(Eyes(df, mode), BATCH, shuffle=mode == 'train', drop_last=mode == 'train',
                                                         num_workers=os.cpu_count(), pin_memory=True, persistent_workers=mode == 'train')

# %% [markdown]
# ## 5. Model
# One network with three answers: refer, photo quality, and grade (the grade only helps learning).
# The final layer is simple enough that the heatmap (CAM) comes straight from the model, so it also works offline.

# %%
class Net(nn.Module):
    def __init__(s, pretrained=True):
        super().__init__()
        s.body = timm.create_model(BACKBONE, pretrained=pretrained, num_classes=0, global_pool='', drop_path_rate=.2)
        d = s.body.num_features
        s.refer, s.quality, s.grade = nn.Linear(d, 1), nn.Linear(d, 1), nn.Linear(d, 5)
        s.register_buffer('mean', torch.tensor([.485, .456, .406]).view(1, 3, 1, 1)); s.register_buffer('std', torch.tensor([.229, .224, .225]).view(1, 3, 1, 1))
    def features(s, x): return s.body((x - s.mean) / s.std)
    def forward(s, x):
        f = F.dropout(s.features(x).mean((2, 3)), .3, s.training)
        return s.refer(f)[:, 0], s.quality(f)[:, 0], s.grade(f)

class Export(nn.Module):
    """Input: 1x3xSIZExSIZE, RGB, 0-1. Output: refer, quality (chance the photo is usable), grades, heatmap."""
    def __init__(s, net): super().__init__(); s.n = net
    def forward(s, x):
        f = s.n.features(x); v = f.mean((2, 3))
        cam = F.relu((f * s.n.refer.weight.view(1, -1, 1, 1)).sum(1))
        return s.n.refer(v).sigmoid()[:, 0], s.n.quality(v).sigmoid()[:, 0], s.n.grade(v).softmax(1), cam

def loss_fn(out, g):
    r, q, c = out; usable = g < 5
    l = F.binary_cross_entropy_with_logits(q, usable.float(), pos_weight=torch.tensor(.3, device=g.device))
    if usable.any():
        t = (g[usable] >= 2).float() * .96 + .02
        l = .5 * l + F.binary_cross_entropy_with_logits(r[usable], t) + .3 * F.cross_entropy(c[usable], g[usable], label_smoothing=.05)
    return l

@torch.no_grad()
def predict(net, df, mode='eval'):
    net.eval(); R, Q = [], []
    for x, _ in loader(df, mode):
        with torch.autocast('cuda', dtype=torch.float16): r, q, _ = net(x.to(DEVICE).float() / 255)
        R.append(r.float().sigmoid().cpu()); Q.append(q.float().sigmoid().cpu())
    return torch.cat(R).numpy(), torch.cat(Q).numpy()

# %%
net = Net().to(DEVICE)
par = nn.DataParallel(net) if torch.cuda.device_count() > 1 else net
dl = loader(train, 'train'); steps = EPOCHS * len(dl)
decay = [p for p in net.parameters() if p.ndim > 1]; plain = [p for p in net.parameters() if p.ndim <= 1]
opt = torch.optim.AdamW([{'params': decay, 'weight_decay': 1e-2}, {'params': plain, 'weight_decay': 0}], lr=LR)
sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda i: min(1, i / 300) * .5 * (1 + math.cos(math.pi * min(1, i / steps))))
from timm.utils import ModelEmaV3
ema = ModelEmaV3(net, decay=.5 if SMOKE else .998)  # A running average of the weights, which is steadier than the last step.
scaler = torch.amp.GradScaler('cuda'); best, history = -1, []
vu = (val.grade < 5).values
for ep in range(EPOCHS):
    par.train(); t, tot = time.time(), 0.
    for x, g in dl:
        x, g = x.to(DEVICE, non_blocking=True).float() / 255, g.to(DEVICE, non_blocking=True)
        with torch.autocast('cuda', dtype=torch.float16): out = par(x)
        l = loss_fn([o.float() for o in out], g)
        opt.zero_grad(set_to_none=True); scaler.scale(l).backward(); scaler.unscale_(opt)
        nn.utils.clip_grad_norm_(net.parameters(), 2.); scaler.step(opt); scaler.update(); sched.step(); ema.update(net); tot += l.item()
    r, q = predict(ema.module, val)
    row = dict(epoch=ep + 1, loss=tot / len(dl), val_refer_auc=float(roc_auc_score(val.grade[vu] >= 2, r[vu])), val_quality_auc=float(roc_auc_score(vu, q)), secs=time.time() - t)
    history.append(row); print({k: round(v, 4) for k, v in row.items()}, flush=True)
    if row['val_refer_auc'] > best: best = row['val_refer_auc']; torch.save(ema.module.state_dict(), OUT / 'best.pt')
net.load_state_dict(torch.load(OUT / 'best.pt')); pd.DataFrame(history).to_csv(OUT / 'history.csv', index=False)

# %% [markdown]
# ## 6. Choose the thresholds on validation data only
# We aim for 93% sensitivity on validation to leave a margin above the 90% target.

# %%
r, q = predict(par, val)
pos = np.sort(r[vu & (val.grade >= 2).values]); T_REFER = float(pos[int(.07 * len(pos))])
T_QUALITY = float(np.quantile(q[vu], .03))
print('refer threshold', T_REFER, 'quality threshold', T_QUALITY)

# %% [markdown]
# ## 7. Results
# Reported for photos that pass the quality check, plus how many photos were sent back.

# %%
def rates(y, p): return dict(sensitivity=float(p[y].mean()) if y.any() else None, specificity=float((~p[~y]).mean()) if (~y).any() else None)
def evaluate(df, mode='eval', label=None):
    r, q = predict(par, df, mode); g = df.grade.values; u = g < 5; ok = q >= T_QUALITY
    y = (g >= 2) if label is None else label; k = u & ok
    res = dict(photos=int(len(df)), usable=int(u.sum()), auc=float(roc_auc_score(y[u], r[u])), **rates(y[k], r[k] >= T_REFER),
               good_photos_sent_back=float((~ok[u]).mean()), bad_photos_caught=float((~ok[~u]).mean()) if (~u).any() else None)
    # Retake counts as "not missed", because the patient is photographed again or referred.
    res['missed_sick'] = int((k & y & (r < T_REFER)).sum()); res['sick'] = int((y & u).sum())
    groups = df.group.values if 'group' in df else df.name.values
    by = list(pd.Series(range(len(df))).groupby(groups).apply(list)); rng = np.random.default_rng(0); S, P, A = [], [], []
    for _ in range(500):
        i = np.concatenate([by[j] for j in rng.integers(0, len(by), len(by))]); j = i[k[i]]
        if y[j].all() or not y[j].any(): continue
        z = rates(y[j], r[j] >= T_REFER); S.append(z['sensitivity']); P.append(z['specificity']); A.append(roc_auc_score(y[j], r[j]))
    for n, v in [('sensitivity', S), ('specificity', P), ('auc', A)]: res[n + '_ci95'] = [float(a) for a in np.percentile(v, [2.5, 97.5])]
    return res, r, q
metrics = {}
metrics['ddr_test'], *_ = evaluate(test)
metrics['ddr_test_simulated_field_photos'], *_ = evaluate(test, 'stress')
metrics['idrid_external'], ri, qi = evaluate(idrid)
metrics['idrid_external_including_macular_oedema'], *_ = evaluate(idrid, label=((idrid.grade >= 2) | (idrid.dme >= 2)).values)
metrics['ddr_test_missed_by_grade'] = {int(g): float((predict(par, test[test.grade == g])[0] < T_REFER).mean()) for g in [2, 3, 4]}
print(json.dumps(metrics, indent=1))

# %% [markdown]
# ## 8. Do the heatmaps point at real damage?
# IDRiD has hand-drawn damage areas. We check whether the hottest heatmap point lands on one, and compare with chance.

# %%
exp = Export(net).eval().to(DEVICE); hits, chance = [], []
try:
    seg = {}
    for f in all_files:
        s = str(f).replace('%20', ' ')
        if 'Segmentation' in s and f.suffix.lower() == '.tif' and 'Optic Disc' not in s:
            seg.setdefault('_'.join(f.stem.split('_')[:2]), set()).add(f)
    raw = {f.stem: f for f in all_files if 'Segmentation' in str(f) and f.suffix.lower() == '.jpg'}
    for k, masks in seg.items():
        if k not in raw: continue
        img = cv2.cvtColor(cv2.imread(str(raw[k])), cv2.COLOR_BGR2RGB); m = np.zeros(img.shape[:2], np.uint8)
        for f in masks:
            a = cv2.imread(str(f), cv2.IMREAD_UNCHANGED)
            if a is not None: m |= ((a if a.ndim == 2 else a[..., :3].max(2)) > 0).astype(np.uint8)
        # Draw the mask on the photo's red channel position by preparing both with the same crop.
        bright = img.max(axis=2) > 20; ys = np.where(bright.mean(1) > .02)[0]; xs = np.where(bright.mean(0) > .02)[0]
        c = m[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]; n = max(c.shape); sq = np.zeros((n, n), np.uint8)
        sq[(n - c.shape[0]) // 2:(n - c.shape[0]) // 2 + c.shape[0], (n - c.shape[1]) // 2:(n - c.shape[1]) // 2 + c.shape[1]] = c
        with torch.no_grad(): p, _, _, cam = exp(torch.from_numpy(prepare(img)).permute(2, 0, 1)[None].to(DEVICE).float() / 255)
        if p.item() < T_REFER: continue
        cam = cam[0].cpu().numpy(); cell = cv2.resize((sq > 0).astype(np.float32), cam.shape[::-1], interpolation=cv2.INTER_AREA) > 0
        hits.append(bool(cell[np.unravel_index(cam.argmax(), cam.shape)])); chance.append(float(cell.mean()))
    metrics['heatmap_check'] = dict(photos=len(hits), peak_on_damage=float(np.mean(hits)), expected_by_chance=float(np.mean(chance)))
except Exception as e: metrics['heatmap_check'] = dict(error=repr(e))
print(metrics['heatmap_check'])

# %% [markdown]
# ## 9. Export for the backend, and check that the exported file gives the same answers

# %%
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', 'onnx', 'onnxruntime'], check=True)
import onnxruntime as ort
exp = Export(net).eval().cpu()
kw = dict(dynamo=False) if int(torch.__version__.split('.')[1]) >= 5 or int(torch.__version__.split('.')[0]) > 2 else {}
torch.onnx.export(exp, torch.zeros(1, 3, SIZE, SIZE), str(OUT / 'model.onnx'), input_names=['image'], output_names=['refer', 'quality', 'grades', 'heatmap'], opset_version=17, **kw)
sess = ort.InferenceSession(str(OUT / 'model.onnx'), providers=['CPUExecutionProvider'])
parity, worst = OUT / 'parity', 0.; parity.mkdir(exist_ok=True); expected = []
pick = idrid.assign(r=ri, q=qi).groupby('grade').head(4)
for _, d in pick.iterrows():
    img = cv2.cvtColor(cv2.imread(d.path), cv2.COLOR_BGR2RGB); h, w = img.shape[:2]
    small = cv2.resize(img, (1400, round(h * 1400 / w)), interpolation=cv2.INTER_AREA); f = parity / f'{d["name"]}.jpg'
    cv2.imwrite(str(f), cv2.cvtColor(small, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 92])
    x = prepare(cv2.cvtColor(cv2.imread(str(f)), cv2.COLOR_BGR2RGB)).transpose(2, 0, 1)[None].astype(np.float32) / 255
    a = sess.run(None, {'image': x})
    with torch.no_grad(): b = exp(torch.from_numpy(x))
    worst = max(worst, abs(float(a[0][0]) - b[0].item())); expected.append(dict(file=f.name, grade=int(d.grade), refer=float(a[0][0]), quality=float(a[1][0])))
print('largest PyTorch/ONNX difference', worst); assert worst < 1e-3
(parity / 'expected.json').write_text(json.dumps(expected, indent=1))
meta = dict(version=VERSION, size=SIZE, backbone=BACKBONE, referThreshold=T_REFER, qualityThreshold=T_QUALITY, clinicallyValidated=False,
            trainedOn=['DDR'] + (sorted(extra.source.unique().tolist()) if len(extra) else []), licence='Non-commercial use only (because of DDR)', trainingPhotos=len(train), externalTest='IDRiD', validatedCameras=[], metrics=metrics, sha256=hashlib.sha256((OUT / 'model.onnx').read_bytes()).hexdigest())
(OUT / 'model.json').write_text(json.dumps(meta, indent=1))
os.remove(OUT / 'best.pt')
with zipfile.ZipFile(OUT / 'export.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for f in [OUT / n for n in ('model.onnx', 'model.json', 'history.csv')] + sorted(parity.iterdir()): z.write(f, f.relative_to(OUT))
print('MODEL_JSON', json.dumps(meta)); print('FINISHED', os.path.getsize(OUT / 'export.zip') // 2**20, 'MB')
