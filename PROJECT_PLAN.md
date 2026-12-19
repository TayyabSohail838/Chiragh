# Chiragh: project, hackathon and business plan

*Chiragh (چراغ) means "lamp" in Urdu. Last updated 20 December 2026. Nothing here has been tested on patients yet.*

**In one line:** we help Lady Health Workers (LHWs) find people at risk of diabetes, bring the eye check to their village, and make sure those who need a doctor actually reach one.

**Contents:** [1. Problem](#1-the-problem) · [2. Solution](#2-the-solution) · [3. Phone cameras](#3-will-it-work-on-every-phone-camera) · [4. Data](#4-how-we-collect-the-data) · [5. Training](#5-how-we-train-the-model) · [6. Hackathon](#6-how-to-win-the-hackathon) · [7. Business model](#7-business-model) · [8. Risks](#8-risks-and-safety) · [9. Next steps](#9-next-steps) · [Sources](#sources)

---

## 1. The problem

| Fact | Figure | Source |
|---|---|---|
| Adults with diabetes in Pakistan (2024) | 34.5 million | [1] |
| Share who don't know they have it | 26.9%, about 9.3 million | [1] |
| People with diabetes who have eye damage (diabetic retinopathy) | About 29% (pooled; mostly hospital studies, so possibly high) | [2] |
| People with diabetes whose sight is threatened | About 8.6% (same caution) | [2] |
| Lady Health Workers | Roughly 90,000–110,000, depending on source and year | [3][4] |

**The gap most teams will miss.** Using LHWs to find eye patients has already been tried in Pakistan. A 2020 Sightsavers study found that clinic staff said *most people referred by LHWs never came to the eye clinic* [5]. The reasons included:

- cost, missing transport, and long queues at government hospitals
- limits on women travelling outside their community
- patients not trusting LHWs' advice on eye disease
- nobody tracking whether the LHW's referral was followed

The same study found that counselling and patient tracking with automatic reminders worked well.

**So detection alone isn't the product. Getting the patient to treatment is.**

## 2. The solution

1. **Find.** The LHW asks a few questions, by Urdu voice or by tapping, and measures the waist. The app gives a diabetes risk score and checks for danger signs.
2. **Confirm.** People at risk get a finger-prick glucose test.
3. **Check the eyes nearby.** A trained technician visits the Basic Health Unit (BHU) with one portable eye camera shared by about 20 LHWs. The AI answers *refer*, *don't refer* or *retake photo*, and shows which area of the eye it reacted to.
4. **Close the loop.** The app books the doctor, sends reminders, and keeps the case open until the patient is seen.

### What makes it different
- We measure **patients who reached care**, not photos taken.
- The eye check comes to the patient, which removes the travel barrier for everyone who doesn't need a referral.
- The questions and referral tracking work without internet, then sync later.

### How each part decides

| Part | Method | Why |
|---|---|---|
| Urgent danger signs | Fixed rules, signed off by a doctor | Must be predictable and checkable |
| Diabetes risk | RAPID, a score developed in Pakistan | Already published and simple |
| Urdu voice | Speech-to-text, always confirmed on screen | The best tested model still got about 18% of words wrong in conversation [6] |
| Eye photo | AI model, with an eye doctor reviewing referrals | AI supports the doctor and does not diagnose |

**RAPID score** [7]: age 40–50 = 1 point, over 50 = 3 · waist at least 80 cm (women) or 90 cm (men) = 2 · family history = 1. A score of **4 or more** means at risk.

> **Safety note:** at a cut-off of 4, RAPID caught only 44–47% of cases in its original validation [8]. A low score must never be shown as "you're fine". Anyone with symptoms gets a glucose test whatever their score, and a doctor should decide whether to use a lower cut-off.

## 3. Will it work on every phone camera?

**The questions, risk score and referral tracking: yes, on almost any smartphone. The eye check: no.** We should never claim otherwise, because a medical judge will spot it immediately.

The damage is on the retina, at the back of the eye. A bare phone camera can't see it. It needs a special lens and light passing through the pupil. More training data cannot fix a photo that doesn't show the retina.

There is direct evidence from Karachi. A study there tested a smartphone-based eye camera, with patients' pupils widened by drops and images read by certified human graders [9]:

- It caught **69.9%** of eyes with diabetic eye disease, so it missed about 3 in 10.
- **18.6%** of its images were unreadable, against 10.2% for the desktop camera.

With purpose-built handheld cameras, results are much better. In one Indian pilot, AI caught 100% of patients needing referral, with images taken by a minimally trained health worker [10]. It was a small pilot, so we shouldn't promise the same.

**Our approach: three levels**

| Level | Equipment | What it offers |
|---|---|---|
| 1 | Any smartphone | Questions, risk score, danger signs, booking, reminders |
| 2 | Portable eye camera, shared between LHWs | AI eye screening (**our main product**) |
| 3 | Tested phone models with one standard lens | Research only, until our own trial shows it is safe |

**How we support more devices over time**
- **Photo quality check first.** If the photo is blurred, dark or missing key areas, the app says "retake" and gives no result. After two failed attempts, the patient is referred.
- **Approved device list.** We add a camera only after testing on that exact camera.
- **One fixed lens holder.** It keeps distance and lighting the same on every phone.

## 4. How we collect the data

We don't need to start from zero. We use public images to teach the model the disease, then a smaller set of our own to teach it *our camera and our patients*.

### Stage 1: public datasets (free, start now)

| Dataset | Images | Use | Check before use |
|---|---|---|---|
| DDR (China) | 13,673 | Main training | **Non-commercial only** (CC BY-NC-SA 4.0) |
| DeepDRiD (China), Paraguay, SUSTech-SYSU (China) | about 4,600 together | Extra training from other cameras | Open licences; credit the authors |
| APTOS 2019 (India) | 3,662 labelled | South Asian patients | **Non-commercial research and education only** |
| mBRSET (Brazil) | 5,164 | **Handheld camera** photos from real field conditions | Needs training certificate and signed agreement |
| IDRiD (India) | 516 | Independent test, never training. Includes marked damage areas, so we can test the explanations | Open licence (CC BY 4.0); credit the authors |
| Messidor-2 (France) | 1,748 | Final testing only, never training | Access on request |

We don't use EyePACS (about 88,700 photos), because its rules allow use only for its own competition, which is over.

> **Business warning:** "free to download" does not mean "free to sell". These sets are fine for a hackathon or research demo. Before charging money, get written permission or retrain on data we have rights to.

### Stage 2: our own Pakistani data (after the hackathon)

1. **Find a partner** such as an eye hospital or diabetes centre. They already see the right patients and have doctors to label photos.
2. **Get ethics approval** from the partner's review board *before* taking any photo.
3. **Take paired photos.** Photograph the same eye with the hospital camera and our portable camera. The hospital photo gives the trusted answer.
4. **Label properly.** Two trained graders work separately, and a senior eye doctor settles disagreements.
5. **Record the conditions:** camera, pupil drops or not, age, sex, district, and photo quality.
6. **Keep the bad photos.** They train the quality check.
7. **Include variety:** men and women, different ages, cataract patients, and all target districts.

### How much do we need?

| Goal | Rough target | Reason |
|---|---|---|
| Hackathon demo | Public data only | Enough to show it working |
| Adapt to our camera | 1,000–3,000 labelled photos | Planning estimate; we add more until results stop improving |
| Prove accuracy for one camera | **About 1,600 patients with diabetes** | To measure 90% sensitivity within ±5 points we need about 138 people with serious disease, at 8.6% of patients |

Patients used to *prove* accuracy must never be used for training. Each new camera needs its own test, though it may be smaller.

**Consent and privacy:** use a consent form in simple Urdu, read aloud if needed. Give each patient a code instead of a name on photos. Encrypt files. Allow patients to withdraw. Never collect photos over WhatsApp.

## 5. How we train the model

Our laptop has no suitable graphics card, so training happens on Kaggle or Google Colab. The app itself runs on the laptop.

1. **Start with a simple question.** "Refer or don't refer" is easier and more useful than five severity grades. *Refer* means moderate disease or worse, or swelling at the centre of the retina (where the labels include it).
2. **Split by patient, not by photo.** If one patient's left eye is in training and the right eye is in testing, the score is falsely high. This is a very common mistake.
3. **Clean the images.** Crop the black border, resize to about 512×512, and remove duplicates across datasets.
4. **Train a quality model** that decides whether a photo is usable.
5. **Train the disease model.** Start from a pre-trained network such as EfficientNet, which is small enough for a phone. Give extra weight to diseased eyes because they are rare.
6. **Imitate poor cameras in training.** Randomly add blur, glare, darkness, colour shifts and cropping.
7. **Fine-tune on handheld photos:** first mBRSET, then our own paired photos.
8. **Set the decision threshold on separate data.** Favour catching disease over avoiding false alarms.
9. **Test on a camera and country the model has never seen.** Report that result, not the training result.
10. **Add explanations.** Heatmaps (Grad-CAM) show where the model looked. Compare them with the marked damage in IDRiD, because a heatmap can look convincing and still be wrong.
11. **Convert for offline use** (ONNX or TensorFlow Lite), then confirm the results match the original model.

**Targets before any real patient relies on it**

| Measure | Target |
|---|---|
| Sensitivity (sick people correctly caught) | At least 90% |
| Specificity (healthy people correctly cleared) | At least 85% |
| Unreadable photos | Below 10%, always reported |
| Results by sex, age, district and camera | No group clearly worse |

These are our own goals. The clinical partner should confirm them. **Never quote "accuracy" alone:** if 9 in 10 people are healthy, a model that says "healthy" every time is 90% accurate and useless.

## 6. How to win the hackathon

### Which one to enter

| Hackathon | Dates | Fit |
|---|---|---|
| **Harvard HSIL Hackathon 2027** [11] | Applications and selection: Dec 2026 – 30 Jan 2027. Event: 16–17 April 2027 | **Best choice.** Health and AI theme, free, existing ideas allowed, team keeps ownership. Pakistan hubs: GIFT University (Gujranwala) and IRADA (Islamabad) |
| Innovate 2.0 [12] | Registration closes 1 Jan 2027. Event: 15–17 Jan 2027 | Only if eligible: ages 18–35 *and* members of a Jamaat under the World Federation. $3,000 prize pool |
| Smart India Hackathon | – | Source of the original idea. Check eligibility before considering it |

For HSIL, **each team member must apply separately** to the same hub with exactly the same team name. Each hub sets its own deadline, so contact the hub now.

### What the judges score

HSIL publishes its scoring sheet: 10 criteria, 2 points each, 20 in total [13]. None of them is "best AI model". A working demo helps, but the business, evidence and pitch win the points.

| Criterion | How we get 2 out of 2 |
|---|---|
| 1. Problem | 9.3 million undiagnosed, *and* most LHW eye referrals never arrive |
| 2. Value and innovation | We close the referral gap; others stop at detection |
| 3. Opportunity | Interview 10 LHWs, 3 doctors and 1 health official before April, and quote real numbers |
| 4. Competition | Show the table below and be fair to competitors |
| 5. Business model | Price per completed screening, with the cost calculation |
| 6. Go-to-market | One named district, one named hospital, one named partner |
| 7. Ask | PKR 3.2 million for a 6-month pilot, with milestones |
| 8. Team | **Add a doctor or public health student.** Likely our biggest gap |
| 9. Presentation | One story, few words on slides, practised at least 20 times |
| 10. Q&A | Prepare the answers below; admit what we don't know |

### Competition

| Alternative | Strength | Our difference |
|---|---|---|
| Hospital eye check | Most trusted | Far away, with long queues |
| AI eye cameras (such as Remidio Medios, EyeArt) | Published clinical results | They are detection tools; we run the full path from household to doctor. **Could be our supplier** |
| VistaView smartphone camera | Already studied in Karachi | Hardware only; 18.6% unreadable images |
| Sehat Kahani telehealth | Has already worked with LHWs and online doctors [14] | Not focused on diabetic eyes. **Could be our doctor partner** |

### The 3-minute pitch

> **(0:00 – Hook)** "In Pakistan, 34 million adults have diabetes. Nine million don't know it. Some will find out only when they start to go blind.
>
> **(0:25 – Insight)** Health workers have already been trained to find these patients. But clinics reported that most of the people they referred never arrived. The clinic is far, the queue is long, and nobody follows up. Pakistan doesn't just have a detection problem. It has an *arrival* problem.
>
> **(0:55 – Solution and demo)** Our app helps a Lady Health Worker find people at risk in a few minutes, in Urdu, even without internet. One portable camera then visits the local health unit. AI checks the eye and shows the doctor exactly where it looked. Then we do what others don't: we book, remind and track until the patient is seen.
>
> **(1:45 – Business)** Health programmes and clinics pay about 500 rupees per completed screening. We estimate it costs us about 350. Patients never pay the health worker.
>
> **(2:15 – Proof and honesty)** We have spoken to **[number]** health workers and built a working demo. We have not yet tested it on patients. That is our next step.
>
> **(2:35 – Ask)** We need 3.2 million rupees, one district and one hospital partner to screen 1,600 people in six months. We'll be judged by one number: how many patients reached a doctor."

Fill in **[number]** only with interviews you have really done.

### Demo plan (under 60 seconds)
1. Speak symptoms in Urdu; the app fills in the form and asks for confirmation.
2. The risk score appears: "Glucose test needed."
3. Upload a blurred eye photo; the app **refuses it** and asks for a retake. Judges remember this, because it shows safety.
4. Upload a good photo: "Refer", with a heatmap.
5. The doctor's screen shows the case, the booking and the reminder.

Record a backup video in case the internet fails. Use sample patients only, and say so.

### Hard questions to prepare

| Question | Short answer |
|---|---|
| How accurate is it? | "On public data it scored **[our real result]**. We have no field result yet. The pilot measures that on about 1,600 patients." |
| What if the AI misses someone? | "Every result says it isn't a diagnosis. Unclear photos are referred. Doctors also review a sample of 'don't refer' results." |
| Why not just use a phone? | "We checked. A Karachi study with a smartphone camera missed 3 in 10, so we use a proper portable camera." |
| LHWs are already overworked. Why would they use it? | "It's a real risk. We keep it to a few minutes, pay a small incentive, and leave the photos to a technician." |
| How do you reach men? | "LHWs reach fewer men, so we add screening days at mosques, markets and workplaces." |
| Who approves this? | "We'll ask DRAP, the drug and device regulator, how it classifies our software before any sale." |
| Why won't a bigger company copy you? | "They can copy the AI. Local partnerships, trusted health workers and referral data are harder to copy." |

## 7. Business model

### Who uses it, who benefits, who pays

| Role | Who |
|---|---|
| User | LHWs, technicians, doctors |
| Beneficiary | People with or at risk of diabetes |
| **First payer** | NGOs, donors and company CSR programmes (smaller, usually quicker to agree) |
| **Second payer** | Private diabetes clinics, labs, employers |
| **Long-term payer** | Provincial health departments (large but slow) |

LHWs' patients should never be charged: cost is already one of the main reasons people don't go.

### How we earn

| Income | Draft price | Customer |
|---|---|---|
| **Completed eye screening** (main) | PKR 500 each | NGOs, clinics, health departments |
| Software for health workers | PKR 300 per worker per month | Health departments, NGOs |
| Screening days | PKR 800 per person, including glucose test | Employers, factories |
| Set-up and training | One-time fee per district | Programme owners |

We will **not** sell patient data or take commission for sending patients to particular hospitals or medicines.

### Cost of one screening team per month

*Every cost below is a planning assumption. Replace it with a real quote before pitching.*

| Cost | PKR per month |
|---|---|
| Portable camera (PKR 1,000,000 over 36 months) | 27,778 |
| Technician | 45,000 |
| Transport | 20,000 |
| Cloud and software | 15,000 |
| Training and support | 15,000 |
| **Fixed total** | **122,778** |
| Doctor review (30% of photos × PKR 150) | 45 per screening |

| At 400 screenings a month | |
|---|---|
| Cost per screening | **PKR 352** |
| Price | PKR 500 |
| Left over before office costs | PKR 148 each (about 30%) |
| **Break-even** | **About 270 screenings a month** |

The main risk is volume. At 200 screenings a month, we lose money. This is why each camera is shared by many LHWs and also used for paid screening days.

### Market size

| Level | Calculation | Yearly value |
|---|---|---|
| Whole need | 25.2 million diagnosed adults × 1 check × PKR 500 | PKR 12.6 billion (theoretical) |
| LHW software | 90,000 workers × PKR 300 × 12 | PKR 324 million |
| Realistic early goal | 1% of diagnosed adults = 252,000 checks | PKR 126 million |

Even 1% needs about 53 teams working at full volume, so it's a multi-year goal.

### Getting customers

1. **Months 0–3:** interviews, demo, and a signed letter of interest from one eye hospital.
2. **Months 4–9:** paid or grant-funded pilot in one district.
3. **Months 10–18:** use the results to win 2–3 NGO, clinic or employer contracts.
4. **Month 18 onwards:** approach the provincial health department with proof.

Possible partners: Sightsavers, Fred Hollows Foundation, Al-Ibrahim Eye Hospital, Sehat Kahani, university hospitals. *None has been contacted yet.*

### The ask: PKR 3.2 million for a 6-month pilot

| Item | PKR |
|---|---|
| One portable camera | 1,000,000 |
| Photo labelling (1,600 patients × 2 graders × 150) | 480,000 |
| Coordinator | 360,000 |
| Training and travel | 300,000 |
| Technician | 270,000 |
| 3,000 glucose tests | 180,000 |
| Phones and internet | 150,000 |
| Ethics and legal | 100,000 |
| Cloud | 90,000 |
| Emergency reserve (10%) | 293,000 |
| **Total** | **3,223,000** |

Most of the 1,600 patients with diabetes should come from the partner's clinic. Village testing alone would not find enough in six months.

**Funding later:** the government's Pakistan Startup Fund gives grants without taking ownership, but only as the last part of a round where private investors have already committed, and from $50,000 [15]. It suits us after the pilot, not before.

**Pilot success means:**
- at least 60% of referred patients see a doctor (our target)
- at least 90% sensitivity for patients needing referral
- fewer than 10% unreadable photos
- LHWs still using the app in month 6

## 8. Risks and safety

| Risk | What we do |
|---|---|
| AI misses a sick patient | High-sensitivity setting, doctor review, clear "not a diagnosis" message |
| Too many false alarms flood hospitals | Doctor checks photos before the patient travels |
| Patients still don't go | Counselling, reminders, transport help, tracking |
| Voice mistakes, or Pashto, Sindhi, Punjabi and Balochi speakers | Confirm on screen; picture and tap options |
| Patient data leaks | Encryption, limited access, codes instead of names |
| Regulation | Legal advice says diagnostic software may count as a medical device [16]; ask DRAP early |
| Dataset licences block sales | Permissions, or retrain on our own data |

**Nobody should use this to make decisions about real patients until a doctor has approved the rules and a supervised trial is complete.**

## 9. Next steps

**This week**
- [ ] Contact the GIFT or IRADA hub and confirm its deadline
- [ ] Find a doctor or public health student to join
- [ ] Each team member submits an HSIL application

**January**
- [ ] Interview 10 LHWs, 3 doctors and 1 health official
- [ ] Build the triage app demo
- [ ] Request access to mBRSET (needs a training certificate)

**February – March**
- [ ] Train the first eye model on public data and record honest results
- [ ] Get real quotes for cameras and glucose tests; update section 7
- [ ] Ask one eye hospital for a letter of interest

**April**
- [ ] Practise the pitch with strangers and doctors
- [ ] Compete on 16–17 April

## Sources

1. [IDF Diabetes Atlas: Pakistan](https://diabetesatlas.org/data-by-location/country/pakistan)
2. [Prevalence of diabetic retinopathy in Pakistan: systematic review (2018)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5954404/)
3. [WHO: Lady Health Workers in Pakistan](https://www.emro.who.int/pak/programmes/service-delivery-lady-health-workers.html)
4. [UNICEF / Oxford Policy Management: LHW Programme evaluation (2019)](https://www.unicef.org/pakistan/media/3096/file)
5. [Sightsavers: diabetic retinopathy services in Pakistan (2020)](https://www.iapb.org/wp-content/uploads/2020/11/LHW-Diabetic-Retinopathy-Pakistan_Final.pdf)
6. [WER We Stand: benchmarking Urdu speech recognition](https://arxiv.org/html/2409.11252v3)
7. [RAPID score in the National Diabetes Survey of Pakistan (2021)](https://www.dovepress.com/ndsp-09-risk-assessment-of-pakistani-individual-for-diabetes-rapid-nda-peer-reviewed-article-DMSO)
8. [RAPID: original study (2012)](https://scholars.aku.edu/en/publications/risk-assessment-of-pakistani-individuals-for-diabetes-rapid/)
9. [VistaView smartphone camera study, Karachi (2024)](https://journals.plos.org/digitalhealth/article?id=10.1371/journal.pdig.0000649)
10. [Offline AI on a smartphone-based eye camera, India (2019)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6692680)
11. [HSIL Hackathon 2027](https://hsph.harvard.edu/research/health-systems-innovation-lab/work/hsil-hackathon-2027-building-high-value-health-systems-leveraging-ai/)
12. [Innovate 2.0](https://innovate.pak-federation.org/)
13. [HSIL 2027 judging rubric](https://hsph.harvard.edu/wp-content/uploads/2026/11/HSIL-Hackathon-2027-Judging-Rubric-Pitch-Tips.pdf)
14. [Telemedicine with LHWs and Sehat Kahani (2021)](https://www.frontiersin.org/journals/global-womens-health/articles/10.3389/fgwh.2021.705262/epub)
15. [Pakistan Startup Fund](https://www.techjuice.pk/pakistan-startup-fund-equity-free-grants-application-process/)
16. [Pakistan's legal framework for digital health](https://courtingthelaw.com/?p=477456)

Dataset sizes: [APTOS, IDRiD and Messidor-2](https://arxiv.org/pdf/2504.21464) · [mBRSET](https://physionet.org/content/mbrset/1.0/). EyePACS and DDR sizes come from search summaries of research papers. Check every dataset's size and licence on its official page.
