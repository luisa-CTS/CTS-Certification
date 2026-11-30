# CTS Onboarding · No Bull, Just Build

**One onboarding for everyone**, played as a platformer, ending in the *CTS Certified BIM Modeler* certificate.
Outside candidates and new CTS hires go through the same thing at **`/certification`**.

## How it works

1. **Sign in.** Candidates register (name, email, phone, country, LinkedIn, CV as PDF, 4–6 digit PIN) and come back with
   email + PIN; 5 wrong PINs lock that email for 15 minutes. **CTS staff** sign in with their @ctsbim.com Google account
   at `/` and land in the same game.
2. **The job site.** After the title screen, a top-down job site shows the four worlds along a haul road, with the
   player's save: progress per world, bosses beaten, bolts and power-ups. **C = Continue** jumps to the next thing to do.
   **S = Save** (progress is stored after every action; Save stamps the time), **X = Reset** starts everything over
   (on a world's map it starts just that world over; later worlds lock again). A reset never takes away bolts, gear,
   hand-ins, exam attempts or the certificate. **G = Gear shop**: bolts buy hard hats, vests, boots and extras for the
   hero (looks only; catalogue in `shared/gear.ts`).
3. **Study + play.** Every onboarding task is a module (a stage). Enter opens the full reading; "I've read it" opens the
   stage. Modules that ask for something (answers, a screenshot, a sheet) have a **hand-in** box (text or a PDF, PNG,
   JPG or ZIP up to 20 MB). Hand-ins are kept for managers; nothing reviews or blocks on them.
   **Stages differ by world** (`src/game/stageGen.ts`, `src/game/stageExtras.ts`): crates hold power-ups (hard hat =
   one free hit, nail gun = X fires 12 nails, site coffee = 7 s fast and untouchable, spring boots = 15 s higher jumps);
   every stage hides one invisible crate, and most have a pipe down to a bonus room (stand on it, press ↓).
   World 1 has spring pads, planks that give way and survey drones; world 2 conveyor belts, crane beams and flying duct
   fittings; world 3 leaking joints, flooded trenches and hopping clashes; world 4 scissor lifts, wind gusts and gulls.
4. **Bosses.** Each world ends with its own boss, which opens once every stage of the world is built:
   *The Paperwork Bull* (flying RFIs), *The Spool Bull* (rolling spools), *The Clash Bull* (steam vents) and
   *The Big Bull* (three rounds, falling beams). **Beating a boss opens the next world.** A locked world can still be
   studied; its stages just can't be played yet.
5. **Final exam.** After the Big Bull: 30 random questions, 80% to pass, 3 attempts 24 h apart, scored on the server.
6. **Certificate.** A PDF with a QR code to **`/verify/<id>`**, a public page that confirms the name, date and score.

**Tasks** come from **`config/template.json`**, a snapshot of the ClickUp "Onboarding TEMPLATE" list (ask Claude to
re-export it when the template changes). Each task keeps its description as markdown with the original links, and
its ClickUp attachments live in **`files/tasks/<taskId>/`**. Players see them as "Files for this module" (signed-in
only). To add a file that isn't in ClickUp (e.g. the Area 10 drawings or the training model), drop it into that task's
folder; it shows up on the module straight away. On a re-export, keep the redactions: the QC Training Day recording
passcode and Bluebeam session ID are replaced with "ask your CTS contact".

**It's a public training, not an employee onboarding.** `config/certification.json` holds what's left out and how the
rest is cleaned up, so a re-export keeps it:
- `exclude`: tasks that need a CTS account (Rippling, ClickUp for Beginners, platform access) and company/HR modules
  (Welcome to the Team, CTS Introduction, Communications & Collaboration, Complete Onboarding Plan, Code of Conduct,
  Roles and Responsibilities, SAT training, Builders Story, Production Meeting Lessons, Tips for Working Remote) plus
  the QC Training Day (a real client set and a live session).
- `libraryExclude`: the Code of Conduct and BIM Engineer career pages.
- `dropSections` / `dropWarningNotes`: "Reviewer check" sections and "⚠️" notes about CTS's own missing SOPs.
- `rewrite`: internal paths (G: drive), the CTS LinkedIn Learning account, Evolve's CTS group key and license form,
  "in the comments" → hand-in, and trade-partner names in the Navisworks SOPs.
- `overrides`: W4.10 30-Day Gate Review becomes "W4.10 Package Self-Review".

Internal ClickUp links are removed from what players see. The five LinkedIn Learning courses were replaced
(`overrides`) by free material: OpenLearn, Autodesk Learn (free account), Procore Learning and Autodesk Help.
`contactEmail` is shown on the sign-up page and as HELP in the game.

**Area 10 training files** (module W2.1, `files/tasks/86bc178wv/`) come from a real project and were anonymized
before going in: only the Area 10 subset (23 sheets, spec sections 40 05 00/07/23/63, the 40 05 xx submittals),
with the client, designer, contractor, people, stamps, file paths and metadata removed from the PDFs and the title
blocks rewritten as a generic "Sr. Construcao Rodriguez / TYP" project. Submittal cover pages, transmittals, letters
and spec copies were dropped and replaced by a neutral cover with the review action and comments. Raw project files
never go into `files/tasks/` (`files/_staging-area10/` is git-ignored). Large files (the 60 MB drawing set, the
training model) belong on the server disk, not in git.

**Library** (`/certification/library`): the ClickUp pages the tasks cite (CTS BIM standards, SOPs, Navisworks SOPs,
guides), exported into **`config/library.json`**. "Resources" lines in a module link straight to the
matching page. The pages' images were downloaded from ClickUp into `public/library/` (65 files) and sit in the text
where they were in ClickUp. A media item without a local `file` shows as "coming soon".

**Exam bank:** the approved stage quizzes plus **[EXAM]** questions generated with **Generate exam bank** on the
Quizzes page and approved like any quiz. The People page warns when there are fewer than 30 approved questions.

**People** (`#/talent`, managers): everyone in the onboarding (candidates and CTS staff), progress, bosses, best exam
score, certificate, CV, LinkedIn, and a profile page per person with every hand-in. CSV export, reset exam attempts,
reset PIN (candidates) and delete (removes the CV, progress, hand-ins and certificate).

Player data lives in `data/`: `candidates.json`, `candidate-progress.json`, `exam-attempts.json`, `certificates.json`,
`deliverables.json`, `cvs/`, `deliverables/` and `quizzes.json`.

## Run locally

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173.

### .env

| Key | What |
|---|---|
| `GOOGLE_CLIENT_ID` | Google OAuth Web client ID (Internal consent screen, origin `http://localhost:5173`) |
| `SESSION_SECRET` | Long random string that signs the session cookie |
| `ANTHROPIC_API_KEY` | Only for **Generate missing quizzes** |
| `PUBLIC_URL` | Public address used in certificate QR codes and verify links (e.g. `https://cts-certification.onrender.com`). Defaults to the address the request came in on |
| `DEV_LOGIN` | `1` allows typing an email without Google. Local testing only; keep `0` |

Managers are listed in `config/access.json`. Crew, check-ins and quizzes are stored in `data/` (`DATA_DIR`).

## Host it (Render)

`render.yaml` defines one web service. **Right now it's the free demo**: the free instance sleeps after 15 minutes
without visits (about a minute to wake up) and has no disk, so sign-ups, CVs and progress are wiped whenever it
restarts. `DEMO_MODE=1` shows a small "DEMO" tag in the app that says so, and makes the server visit its own address
every 10 minutes so it doesn't fall asleep between visits (about 744 of the 750 free hours a month). Data is still
wiped on every deploy and whenever Render restarts the instance. Set `SESSION_SECRET` so a restart doesn't sign
everyone out.

1. Put the project in a private GitHub repository.
2. In Render: **New → Blueprint**, then pick the repo. Set `GOOGLE_CLIENT_ID` (and optionally `ANTHROPIC_API_KEY`) when asked.
3. In Google Cloud, add the Render URL (`https://cts-certification.onrender.com`) to the OAuth client's
   **Authorized JavaScript origins**.

**Going to production** (same service, same URL): change the instance type to **Starter** (about US$ 7/month),
add a disk (name `data`, mount path `/var/data`, 1 GB, about US$ 0.25/month), set `DATA_DIR=/var/data` and delete
`DEMO_MODE`. The comments in `render.yaml` show the same change as a file edit.

Production commands: `npm run build`, then `npm start` (serves the game and the API on `PORT`).

## Tuning

`config/game.json` holds bolts per priority, the boss bonus, world names, boss patterns, world by category, keywords
and power-ups. A task's world comes from its `W2.x` prefix, then its Onboarding Day (days 1–5 → world 1…), then its
category.

## Tests

```bash
npm test
```
