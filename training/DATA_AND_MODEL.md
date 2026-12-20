# Data and model guide

## The model

| | Choice | Why |
|---|---|---|
| Network | EfficientNet-B3 (about 11 million parameters) | Small enough to run without a graphics card, and possibly on a phone later |
| Photo size | 512 × 512 | Early damage is tiny and disappears at 224 × 224 |
| Answers | Refer or not, photo quality, and grade (the grade only helps training) | One model does the screening and the quality check |
| Explanation | Heatmap built into the model | Works offline; we also measure whether it points at real damage |
| Format | ONNX | The same file runs in our backend and in mobile apps |

**Other AI in the project:** triage uses fixed rules, not AI. For Urdu speech, start with the phone's built-in recognition, then try Whisper large, the best model for conversational Urdu in [this comparison](https://arxiv.org/html/2409.11252v3).

## Datasets

| Dataset | Photos | Role | Licence |
|---|---|---|---|
| [DDR](https://github.com/nkicsl/DDR-dataset) (China) | 13,673, including 1,151 unreadable ones | Training, tuning and first test | **CC BY-NC-SA 4.0: non-commercial only** |
| [DeepDRiD](https://github.com/deepdrdoc/DeepDRiD) (China) | About 2,000 | Extra training | CC BY-SA 4.0 |
| [Paraguay](https://zenodo.org/records/4891308) | 1,437 | Extra training | CC BY 4.0: credit the authors |
| [SUSTech-SYSU](https://ndownloader.figshare.com/files/25320596) (China) | 1,219 | Extra training | CC BY 4.0: credit the authors |
| [IDRiD](https://www.kaggle.com/datasets/aaryapatel98/indian-diabetic-retinopathy-image-dataset) (India) | 516 | Independent test, never used in training | CC BY 4.0: credit the authors |

The extra sets are used for training only. More data does not always help, so we also train a DDR-only model and compare both on the same test photos.

> **This model can't be sold or used in a paid service**, because DDR doesn't allow commercial use. It is fine for a hackathon demo and research. The Kaggle copy of DDR says "MIT", but the authors' own page sets the data licence above.

## Results (20 December 2026)

Two models, same settings, tested on photos they never trained on. Brackets show the 95% range.

| Test | With extra photos (**used in the app**) | DDR only |
|---|---|---|
| **IDRiD, India: 516 photos, independent** | | |
| Overall score (AUC, 1.0 is perfect) | **0.958** (0.941–0.973) | 0.922 (0.897–0.946) |
| Diseased eyes found | 98.8%: missed 4 of 323 | 98.8%: missed 4 of 323 |
| Eyes not needing referral, correctly left alone | **50.8%** (43–58%) | 48.7% |
| **DDR test photos: 2,556** | | |
| Overall score (AUC) | 0.980 | 0.984 |
| Diseased eyes found | 92.6% | 92.6% |
| Eyes not needing referral, correctly left alone | 95.9% | 95.5% |
| Unreadable photos caught | 99.5% | 100% |
| Good photos sent back by mistake | 4.3% | 4.6% |
| **DDR photos made worse to copy field conditions** | | |
| Diseased eyes found | **87.7%** | 85.8% |
| **Heatmap's hottest point lands on marked damage** (80 photos, chance is 31%) | 72.5% | 76.3% |

**What this means**
- The extra photos help on photos from a new place, which matters most for us. On photos like the training set they change almost nothing.
- **Too many false alarms on a new camera.** On the Indian photos, half of the eyes that didn't need referral were flagged. If 8.6% of patients need referral, only about 1 in 6 flagged patients would really need it.
- On poor photos the model misses about 1 in 8 diseased eyes. This is below our 90% target.
- "Diseased" means grade 2 or higher. These are hospital photos, not phone photos from Pakistan, and nobody has tested the model on patients.
- We picked the model after seeing both IDRiD results, so the next model needs a fresh independent test set.

**Next step that would help most:** a few hundred doctor-graded photos from the exact camera we will use, to reset the referral limit. Don't reset it on IDRiD, because then IDRiD is no longer an honest test.

## Where to get more data

### Public sites

| Where | What to get | How | Watch out for |
|---|---|---|---|
| [Kaggle: APTOS 2019](https://www.kaggle.com/competitions/aptos2019-blindness-detection) | 3,662 labelled photos from India | Join the competition and accept its rules, then attach it. The notebook finds it by itself | Non-commercial research and education only; no re-sharing |
| [Kaggle: EyePACS 2015](https://www.kaggle.com/competitions/diabetic-retinopathy-detection) | About 88,700 photos | **Don't use** | Its rules allow use only for that competition, which is over. Re-uploaded copies don't change this |
| [PhysioNet: mBRSET](https://physionet.org/content/mbrset/1.0/) | 5,164 **handheld camera** photos, closest to our use | Make an account, do the CITI training, sign the agreement | Needs approval; follow the agreement about where data may be stored |
| [PhysioNet: BRSET](https://physionet.org/content/brazilian-ophthalmological/) | 16,266 photos with quality labels | Check the access terms on the page | Same |
| [ADCIS: Messidor-2](https://www.adcis.net/en/third-party/messidor2/) | 1,748 photos | Request access; add [Google's grades](https://www.kaggle.com/datasets/google-brain/messidor2-dr-grades) | Use only for testing |
| Zenodo, Figshare, Hugging Face, Google Dataset Search | Search "fundus" or "diabetic retinopathy" | Read the licence first | Many are copies of the sets above |

### Partners (the data that will matter most)

| Who | Ask for |
|---|---|
| Eye hospitals (Al-Shifa, LRBT, Al-Ibrahim) | Past photos without names, and new paired photos |
| University hospitals and diabetes centres | Ethics approval, doctors to label photos, a research partner |
| Camera makers (Remidio, Phelcom, VistaView) | A loan camera and sample photos |
| Dataset authors | Written permission for commercial use |

None of these has been contacted yet.

### Rules for collecting data
- Don't scrape photos from Google Images, social media or medical websites. We would have no consent, no reliable labels and no licence.
- Read the licence on the **original** page, not on a re-upload.
- Photos in one dataset often appear in others. Check for duplicates before testing.
- Keep one dataset that training never touches. That result is the honest one.

## Training on Kaggle

1. Edit `train_dr.py`, then run `node training/to_notebook.mjs`.
   - Add `--rehearsal` for a 5-minute test run. Its model is useless, but it proves every step works.
   - Add `--ddr-only` for the comparison model.
2. On Kaggle: **Create → New Notebook → File → Import Notebook** and choose `train_dr.ipynb`.
3. **Add Input:** the [DDR copy](https://www.kaggle.com/datasets/samriddhibagchi/ddr-dataset-credits-to-authors) and [IDRiD copy](https://www.kaggle.com/datasets/aaryapatel98/indian-diabetic-retinopathy-image-dataset). Also add your private "SUSTech SYSU retina photos" dataset, because figshare sometimes refuses downloads from Kaggle. The notebook downloads DeepDRiD and Paraguay itself.
4. **Session options:** GPU T4 x2, internet on.
5. **Save Version → Save & Run All.** It keeps running if you close the browser.
6. Search the log for `SKIPPED`. It means a photo set could not be downloaded and was left out.
7. From the Output tab, download `export.zip`. Copy `model.onnx` and `model.json` to `backend/models/`.

Free limit: 30 GPU hours a week, after phone verification.
