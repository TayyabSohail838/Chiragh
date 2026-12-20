# Chiragh: pitch and demo script

For the team members who will speak. Slides: https://claude.ai/artifact/PHwkhtRVqM7sQKzRfQRxKc (private until you share them). The words to say are also in the notes under each slide.

**Before you use this, fill in:** team names and city, your real number of interviews, and who your doctor is. Say only what is true.

## The 3-minute pitch

About 320 words. That is 2 minutes 20 seconds at a calm speed, plus one sentence for each team member. The rest is for pauses and changing slides.

| Time | Slide | Say |
|---|---|---|
| 0:00 | Chiragh | In Pakistan, thirty-four million adults have diabetes. |
| 0:05 | 9 million do not know | About nine million of them do not know it. Some will find out only when they start to go blind. |
| 0:15 | Never arrived | Health workers already look for these patients. But clinic staff said most of the people they sent never came. The clinic is far. The queue is long. And nobody checks if she arrived. |
| 0:35 | From her door to the doctor | Chiragh means lamp. A Lady Health Worker checks her at home, in Urdu. One eye camera comes to the local health unit. AI sorts the photos, and a doctor decides. Then the case stays open until she is seen. |
| 0:55 | Foot wound, no internet | There is no internet here. The worker taps "foot wound". The app asks: is any part black? Yes. The screen turns red: hospital now, call 1122. The result uses the arm-tape colours she already knows. |
| 1:15 | Bad photo refused | Now the eye. A blurred photo: the app refuses it. A clear photo: send to the doctor. The yellow marks show where the AI looked. They are only a hint. The doctor decides. |
| 1:35 | 4 missed of 323 | On five hundred photos from India that it had never seen, it missed four sick eyes out of three hundred and twenty-three. But it also flags about half of the healthy ones. So a doctor checks before anyone travels. We have not tested it on patients yet. That is our next step. |
| 1:58 | 270 checks a month | Health programmes and clinics pay about five hundred rupees for each finished eye check. We estimate it costs us about three hundred and fifty. One team breaks even at about two hundred and seventy a month. The patient pays nothing. |
| 2:15 | Others do one step | AI eye cameras exist, and some have better proof than we do today. But they find disease. They do not bring her to a doctor. Some could be our partners. |
| 2:27 | Our team | One sentence for each person: why you, for this problem. |
| 2:40 | Judge us by one number | We need three point two million rupees, one district and one eye hospital, to check sixteen hundred people in six months. Judge us by one number: how many patients reached a doctor. Thank you. |

**If you are running late**, skip the "Others do one step" slide. Never skip the sentence "We have not tested it on patients yet."

## The 60-second live demo

Use it if the judges give extra time or ask to see the app. In the 3-minute pitch, the slides are safer.

| Seconds | Do | Say |
|---|---|---|
| 0–10 | Window 1 (health worker): show that it is offline | "No internet. This is normal in a village." |
| 10–35 | Open the prepared patient, tap **دوبارہ جانچ**, then **پاؤں میں زخم** (foot wound), then next. Black part: **ہاں** (yes). Others: **نہیں** (no). Then **نتیجہ دیکھیں** | "She taps pictures. One danger sign is enough: hospital now." |
| 35–50 | Window 2 (technician): add `1-blurred.jpg`, then `2-clear.jpg`, for the same eye | "It refuses the bad photo. Then it finds possible disease." |
| 50–60 | Window 3 (doctor): tap **اے آئی نے کیا دیکھا**, then **اس آنکھ کو ریفر کریں** | "This is where the AI looked. The doctor decides." |

### Get ready (30 minutes before)

1. In PowerShell, inside the `backend` folder, start a clean copy with made-up patients:

   ```
   $env:DATA_DIR = "./data/demo"
   npm run seed
   npm start
   ```

   `seed` prints the password once. Write it down. If `data/demo` is already there from an earlier practice, delete that folder first.
2. Open `http://localhost:4000` in three separate Chrome profiles. One browser window can hold only one login.

   | Window | Phone number |
   |---|---|
   | 1. Health worker | 03000000002 |
   | 2. Technician | 03000000003 |
   | 3. Doctor | 03000000004 |
3. In window 1, red alerts for the made-up emergencies will open. Tap **مریض ہسپتال پہنچ گیا** (reached hospital) on each one until no red is left.
4. In window 1, add two made-up patients and finish a check for each one:
   - one for the foot wound
   - one with only **دھندلا نظر آنا** (blurred sight), for the eye photos
5. Open the foot wound patient in window 1. Open the eye patient in windows 2 and 3.
6. In window 1, press F12, open **Network**, and change "No throttling" to **Offline**. Turning off Wi-Fi is not enough here, because the app runs on the same laptop.
7. In window 2, type the camera name once. Keep the folder `docs/demo-photos` open.

### If something breaks

- Go back to the two demo slides and keep talking. They show the same steps.
- Record a one-minute video of the demo the day before, and keep it on the laptop.
- Do not promise a demo on a real phone yet. It needs the app on an https address first.

## Hard questions

| Question | Answer |
|---|---|
| How accurate is it? | "On 516 hospital photos from India it found 319 of 323 sick eyes. It also flagged 95 of 193 that did not need a doctor. On our worst-quality test photos it found about 88%, which is below our 90% target." |
| Half of healthy people flagged? Isn't that useless? | "It is too many. So a doctor checks each flagged photo before anyone travels. A few hundred graded photos from our own camera should bring it down. The pilot pays for that." |
| What if it misses someone? | "It missed 4 of 323 in that test, so it will miss people. We never say 'you are healthy'. Danger signs go to hospital even without a photo, and the result says it is not a diagnosis." |
| Did a doctor approve the rules? | "Not yet. The app says so on every screen. We have a two-page sheet ready for a doctor to check." Change this when a doctor has signed it. |
| Can you sell this model today? | "No. One training set does not allow business use. Before we sell, we need permission, or we train again on our own photos." |
| Does it listen to Urdu speech? | "Not yet. She taps pictures or types in Urdu. Speech recognition still gets too many Urdu words wrong for a medical app." |
| How do you remind patients? | "Today the app gives the health worker a call list. SMS is not connected yet." |
| Does everything work offline? | "Checks, results and emergency alerts do. Eye photos, booking and the doctor's screens need internet." |
| Why not use the phone's own camera for eyes? | "A phone alone cannot take a good photo of the back of the eye. We use one proper portable camera, shared by about 20 workers." |
| Health workers are already too busy. | "That is a real risk. We keep the check to a few minutes, and a technician takes the photos. The pilot will show if they still use it in month six." |
| Is patient data safe? | "Names, phone numbers and photos are stored encrypted. Each worker sees only their own patients." |
| Why can't a big company copy you? | "They can copy the AI. The hard part is local partners, the workers' trust, and knowing why patients do not arrive." |

If you do not know an answer, say: "We have not tested that yet. Here is how we would find out."

## Practice plan

1. Read it aloud with a timer until you finish in under 2:50.
2. Practise with one person who is not technical. Ask them to repeat the idea. If they say "an AI app for eyes", the arrival part was not clear enough.
3. Practise the hard questions with a doctor.
4. Do the live demo five times from step 1, not only the last part.

---
Photos in `demo-photos`: IDRiD dataset (Porwal et al., 2018), CC BY 4.0, made smaller. We blurred `1-blurred.jpg` ourselves.
