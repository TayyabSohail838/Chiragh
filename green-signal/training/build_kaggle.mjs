// Joins the three Python files into one Kaggle notebook. Usage: node training/build_kaggle.mjs [--rehearsal]
// The rehearsal uses a few photos to find mistakes in minutes. Its results mean nothing.
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const smoke = process.argv.includes('--rehearsal');
const round2 = process.argv.includes('--round2');   // run it in the same Kaggle session, after round 1
const show = (f) => `from IPython.display import Image, display\nimport glob\nfor f in sorted(glob.glob('/kaggle/working/${f}')): print(f); display(Image(f, width=1000))`;
const cells = round2 ? [
  `import os\nos.environ.update(SMOKE='0', ROUND='2', MINUTES='${process.env.MINUTES ?? 25}', PYTHONUNBUFFERED='1', PYTHONPATH='/kaggle/tmp/YOLOX')`,
  ...['common.py', 'cameras.py', 'train.py'].map((f) => `%%writefile /kaggle/tmp/code/${f}\n${read(f)}`),
  `!cd /kaggle/tmp/code && python cameras.py`,
  show('cameras.jpg'),
  `assert os.path.exists('/kaggle/tmp/green_signal/index2.json'), 'The data step failed'\n!cd /kaggle/tmp/code && (CUDA_VISIBLE_DEVICES=0 python train.py tiny & CUDA_VISIBLE_DEVICES=1 python train.py s & wait)`,
  `!ls -la /kaggle/working`,
  show('seen_by_*_r2.jpg'),
] : [
  `import os, subprocess\nos.environ.update(SMOKE='${smoke ? 1 : 0}', MINUTES='45', PYTHONUNBUFFERED='1', PYTHONPATH='/kaggle/tmp/YOLOX')\ndef run(c): subprocess.run(c, shell=True, check=True)\nrun('pip install -q loguru tabulate thop onnx onnxruntime python-dotenv 2>&1 | tail -2')\nrun('mkdir -p /kaggle/tmp/code && cd /kaggle/tmp && rm -rf YOLOX && git clone -q --depth 1 https://github.com/Megvii-BaseDetection/YOLOX')\nrun('nvidia-smi -L; df -h /kaggle/tmp | tail -1; free -g | head -2')`,
  `import kagglehub\npaths = [kagglehub.dataset_download(d) for d in ('hammadmehdi12/pk-traffic-1280', 'abuzarkhaaan/vehicletest2', 'manpreetsingh04/ambulance')]\nos.environ['INPUTS'] = ':'.join(paths); print(paths)`,
  ...['common.py', 'prepare.py', 'train.py'].map((f) => `%%writefile /kaggle/tmp/code/${f}\n${read(f)}`),
  `!cd /kaggle/tmp/code && python prepare.py`,
  `from IPython.display import Image, display\nimport glob\nfor f in sorted(glob.glob('/kaggle/working/labels_*.jpg')): print(f); display(Image(f, width=1000))`,
  `assert os.path.exists('/kaggle/tmp/green_signal/index.json'), 'The data step failed'\n!cd /kaggle/tmp/code && (CUDA_VISIBLE_DEVICES=0 python train.py tiny & CUDA_VISIBLE_DEVICES=1 python train.py s & wait)`,
  `assert all(os.path.exists(f'/kaggle/working/green_signal_{s}_640.onnx') for s in ('tiny', 's')), 'Training failed'\n!ls -la /kaggle/working`,
  `from IPython.display import Image, display\nimport glob\nfor f in sorted(glob.glob('/kaggle/working/seen_by_*.jpg')): print(f); display(Image(f, width=1000))`,
];
const nb = {
  cells: cells.map((t, i) => ({ cell_type: 'code', id: `cell-${i}`, metadata: {}, execution_count: null, outputs: [], source: t.split(/(?<=\n)/) })),
  metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 5,
};
const out = new URL(round2 ? 'kaggle_round2.ipynb' : smoke ? 'kaggle_rehearsal.ipynb' : 'kaggle_train.ipynb', import.meta.url);
fs.writeFileSync(out, JSON.stringify(nb, null, 1));
console.log(`${cells.length} cells written`);
