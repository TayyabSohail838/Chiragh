# Backend and app

The backend for Chiragh, a diabetes and eye screening app (triage, eye photo screening, referrals, reminders and offline sync). It also serves the app screens in `../app`.

> **Demo only.** The triage rules are a draft that no doctor has approved, and the eye model has not been tested on patients. Don't use it for real care.

## Start

Needs Node 24 or newer and about 400 MB of free disk space.

```
npm install
npm run setup     # creates .env with a random encryption key
npm run seed      # optional: demo accounts and made-up patients; prints the password once
npm start         # open http://localhost:4000
npm test
```

Keep a safe copy of `DATA_KEY` from `.env`. Without it, saved names, phone numbers and photos can't be read.

### Adding the eye model
Copy `model.onnx` and `model.json` from the same training run into `models/`, then restart. Without a model the API still works: photos wait for a doctor and no AI result is shown.

Installed now: `dr-multi-b3-v2`. Non-commercial use only. Results and limits are in `../training/DATA_AND_MODEL.md`.

The photos in `test/parity` are from [IDRiD](https://ieee-dataport.org/open-access/indian-diabetic-retinopathy-image-dataset-idrid) (Porwal et al., 2018), CC BY 4.0, made smaller.

## The app screens

Plain HTML, CSS and JavaScript in `../app`, with no build step. Urdu and English.

| Who | Screens |
|---|---|
| Health worker | Symptom pictures, danger-sign questions, result, follow-up list, red emergency alert with a "Call 1122" button |
| Technician | Same, plus adding eye photos |
| Doctor | Both eyes side by side with a decision for each, and an alert when an emergency arrival is not confirmed |
| Admin | None yet |

Every word is in `../app/i18n.js`. Use `../docs/doctor-and-health-worker-sheet.pdf` to have a doctor check the rules and health workers check the words.

### Without internet

- New patients, checks, results, red alerts and emergency steps all work offline. They are saved on the phone first and sent when the internet returns.
- The phone uses the same rules as the server: `src/triage.ts` and `src/symptoms.ts` are sent to it as plain JavaScript. Change a rule in one place only.
- Offline use needs **https** (or localhost). Without it the app works, but saves nothing on the phone and says so.
- Saved data is encrypted, but anyone who can unlock the phone can open the app. Every phone needs a screen lock.
- Signing out is refused while records are waiting. If the login expires, they are kept for the same worker.
- A record the server refuses is shown to the worker, never deleted silently.

## Who can do what

| Role | Sees | Can do |
|---|---|---|
| `lhw` (health worker) | Own patients | Add patients, triage, follow up referrals |
| `technician` | Own district | Same, plus take eye photos |
| `doctor` | Own district | Review photos, manage referrals, see results |
| `admin` | Totals only, no patient details | Manage accounts, see results |

## API

Send `Authorization: Bearer <token>` on every call except `/health` and `/auth/login`.

| Call | Purpose |
|---|---|
| `POST /auth/login` | `{phone, password}` → token, valid 7 days |
| `POST /auth/logout`, `GET /auth/me` | Session |
| `POST /auth/password` | `{oldPassword, newPassword}`. Signs out every device |
| `POST /users`, `PATCH /users/:id` | Create, enable or disable accounts (admin) |
| `POST /patients`, `GET /patients`, `GET /patients/:id` | Patients. Consent is required |
| `POST /voice/symptoms` | Urdu text → suggested symptoms. The worker must confirm them |
| `POST /patients/:id/triage` | Urgency, reasons, next actions and RAPID score. `checks` holds the danger-sign answers; leave one out if the worker is not sure |
| `POST /sync` | Sends records saved offline. Safe to repeat |
| `POST /patients/:id/eye-photos` | Form with `photo`, `eye`, `camera`, `dilated` → `refer`, `no_refer`, `retake`, `refer_unreadable` or `pending_review` |
| `GET /eye-photos/:id/image`, `/heatmap` | Photo, and what the AI looked at |
| `GET /eye-photos/to-review`, `POST /eye-photos/:id/review` | Doctor's review list and decision. `canCancelReferral` is set when the doctor may cancel the visit |
| `POST /referrals/:id/cancel` | Doctor only, after every flagged photo of both eyes is cleared |
| `GET /alerts` | Emergencies whose arrival is not confirmed. `overdue` after 60 minutes |
| `POST /referrals/:id/progress` | `on_the_way`, `handled` (doctor only) or `hospital_told` (old booking cancelled) |
| `GET /referrals` | Most urgent first |
| `POST /referrals/:id/book`, `/close` | Book, then record whether the patient was seen. If not, the reason is required |
| `GET /patients`, `GET /referrals` with `?limit=&offset=` | Read long lists page by page. The total is in the `X-Total-Count` header |
| `GET /reminders`, `POST /reminders/:id/done` | Today's calls and follow-ups |
| `GET /metrics` | Arrival rate (total, women, men), reasons for not arriving, unreadable photos, AI versus doctor |
| `GET /model`, `GET /health` | Model details and status |

## Safety choices

- Fixed rules decide urgency, never AI. They are all in `src/triage.ts`.
- Missing answers never count as low risk.
- A bad photo never gives a "healthy" result. Two bad photos of one eye lead to a referral. The same file sent twice counts once.
- A photo referral is never cancelled automatically. A doctor must clear every flagged photo, in both eyes, and then confirm.
- Any danger sign with a foot wound or vomiting means hospital now. "Not sure" never counts as "no".
- If a patient becomes more urgent, an earlier booking is cancelled, and the app reminds staff to tell the hospital.
- An emergency can't be booked for a later day.
- A doctor checks **every** AI result until the model is clinically validated for that exact camera.
- Ten wrong passwords lock an account for 15 minutes.
- Names, phone numbers and photos are encrypted. Location and other hidden details are removed from photos.

## Not done yet

- Creating the first real admin account. For now, only `npm run seed` makes one, with demo data.
- A forgotten password can't be reset yet.
- Reading reminders and the doctor's review list page by page.
- A check of the rules by a doctor, and of the Urdu words by health workers.
- Alerts when the app is closed. The supervisor alert shows only while the app is open.
- Offline use for booking visits, eye photos and the doctor's screens. These still need internet.
- Speech-to-text. The API takes text; the app will turn speech into text.
- Sending SMS or WhatsApp. Reminders are a call list for staff.
- Video calls with doctors.
- HTTPS, backups and hosting. By default the server only accepts connections from the same computer.
