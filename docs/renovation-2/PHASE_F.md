# Phase F spec (carried from the unmerged plan commit on `claude/nice-sagan-q7ch54`)

The plan's Phase F section is not in `PLAN.md` on main yet. It is copied here unchanged so this PR can be reviewed on its own. When the plan commit merges, this file can be deleted.

### Phase F. Caring for a parent (L)

Goal: a carer can keep a small, separate record for a parent (or another older relative), and bring a clear summary to their doctor.

- **Owner decisions written here:**
  - a carer can add up to two people;
  - new consent purpose `family_care`, off until the carer says yes, with an attestation that the person knows and agreed
    ("My parent knows I keep these notes and is fine with it"). The wording goes into the PR for the owner and into the clinical
    packet;
  - the cared-for person must be 18 or over (the carer enters an age band, not a birth date).
- **What is kept** (signed `care_person` and `care_entry` documents under the carer, kept apart from the carer's own data):
  - a name or role ("Mum", "Papa"), age band, sex for the body rules, conditions from a fixed list plus safety-checked free text;
  - medicines with a schedule (reuse `med_schedule.py`), and a "given" tick;
  - readings: blood pressure, blood sugar (fasting, after a meal, random), weight, pulse;
  - symptoms from a fixed list, visits and the questions for the next one.
- **Never:** this data never reaches the carer's own insights, inspector, Person Model, Orbit, Wrapped, partner sharing or any
  model prompt. It is not in chat in this phase.
- **Reminders** to the carer's phone use the existing push consent and fixed wording that never names a condition or a medicine
  ("A reminder for Mum").
- **Urgent readings:** readings past the thresholds in `clinical_constants.py` show a third-person version of the urgent copy
  ("Call 112 or take Mum to the nearest emergency department now"), new copy that goes into the clinical packet with the review
  banner. The carer's own safety copy is unchanged.
- **Doctor summary:** a printable page for the last 30 or 90 days (readings with the person's own trend, medicines and how often
  they were given, symptoms, questions), built like `doctor_timeline.py`, with "not a diagnosis".
- **Data rights:** removing a person deletes everything about them; the carer's export includes it; deleting the carer's account
  deletes it.
- **Frontend** `/family` in the scan kit, an entry under Me, the doctor summary print view.
- **Done when:**
  - a test proves no `care_*` document is read by the inspector, insights, Person Model, Wrapped, partner sharing or the chat
    pipeline;
  - export and delete tests pass;
  - the urgent threshold cases show the exact new copy;
  - screenshots on a phone and a computer with synthetic data;
  - the gates pass.

