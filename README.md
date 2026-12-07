# Salita — Filipino Words & the Stories Behind Them

An interactive web app for international friends learning common Filipino
words and phrases, paired with the history and culture behind each one.
Built as a strongly-typed full-stack TypeScript monorepo: a React client,
an Express API backed by MongoDB, and a shared types package that keeps
both sides honest.

## What's inside

- **Vocabulary & etymology explorer** — filterable cards across four
  categories (Greetings, Food & Dining, Cultural Values, Everyday Phrases),
  each with a phonetic guide, an English translation, the cultural context
  behind the word, and an audio-playback placeholder.
- **Language history timeline** — five eras from pre-colonial Baybayin
  script through Spanish rule, the American period, independence, and
  modern Taglish/slang, cross-linked to the vocabulary that came out of
  each one.
- **Practice module** — flip-card flashcards and a scored multiple-choice
  quiz, both driven by the same typed data.

## Project structure

```
filipino-lang-explorer/
├── shared/            @filipino-explorer/shared — type contracts only
│   └── src/types.ts     WordItem, LanguageMilestone, QuizQuestion, ApiResponse<T>, ...
├── server/            @filipino-explorer/server — Express + TypeScript API
│   └── src/
│       ├── data/        Mock WordItem / LanguageMilestone / QuizQuestion arrays
│       ├── routes/      /api/words, /api/milestones, /api/quiz
│       ├── middleware/  Error handling (shared ApiResponse envelope)
│       └── app.ts, index.ts
└── client/             @filipino-explorer/client — React + TypeScript (Vite + Tailwind)
    └── src/
        ├── api/          Typed fetch wrapper + endpoint functions
        ├── hooks/        useWords, useMilestones, useQuiz (built on a generic useAsync)
        └── components/   layout/, vocab/, timeline/, quiz/, common/
```

### Why a `shared` package, and how it's actually wired up

Both workspaces import from `shared/src/types.ts`, but **how** they import
from it differs on purpose:

- **Client (Vite):** uses the `@shared/*` alias (configured in
  `vite.config.ts` and mirrored in `tsconfig.app.json` for editor
  IntelliSense) pointing straight at `shared/src`. Vite bundles that source
  directly, so the client can import both types *and* the runtime
  `CATEGORY_META` constant with zero build step for `shared`.
- **Server (Node/NodeNext ESM):** imports only `import type { ... }` from
  `shared/src/types.ts` via a relative path. Type-only imports are fully
  erased at compile time, so there's nothing left to resolve at runtime —
  which sidesteps the usual monorepo headache of getting a second
  workspace's `.ts` source resolved by plain Node ESM. Anywhere the server
  needs an actual runtime value (e.g. validating a `?category=` query
  param), it uses a small local literal array with a comment noting it
  mirrors `shared/src/types.ts`, rather than pulling in a real cross-package
  runtime import.

This keeps both workspaces simple and correct in dev *and* after a
production build, without adding a bundler or a build step to `shared`
just to share four interfaces.

## Getting started

Requires Node.js 18.18+ and npm 10+.

```bash
# from the repo root
npm install          # installs all three workspaces
cp server/.env.example server/.env
cp client/.env.example client/.env

npm run dev           # runs the API (port 4000) and the client (port 5173) together
```

Open http://localhost:5173. The Vite dev server proxies `/api/*` requests
to the Express server, so the client never needs to know the server's port.

Individual workspace scripts, if you'd rather run things separately:

```bash
npm run dev:server     # http://localhost:4000
npm run dev:client     # http://localhost:5173
```

### Building for production

```bash
npm run build          # builds server (dist/) then client (dist/)
npm run start           # runs the built server from server/dist/server/src/index.js
```

The built client (`client/dist/`) is static output — serve it from any
static host, or add a small Express static-file handler if you want the
server to serve it directly.

### Other scripts

```bash
npm run typecheck      # tsc --noEmit / tsc -b across all three workspaces
npm test --prefix server   # server unit tests
npm run lint           # ESLint across client/server/shared
npm run format          # Prettier, writes in place
```

## Roles

**Students** sign in to a dashboard (`/dashboard/student`) with a menu on the left (a scrolling strip on phones). The Dashboard shows a short summary only; each other button opens just its own section:

| Tab | What it shows |
| --- | --- |
| Dashboard | Summary cards: quizzes, activities and performance tasks still to do, and graded work |
| Lectures | Teacher-written lectures for their grade, plus the vocabulary explorer |
| Quizzes | Teacher quizzes (timed, optional due date, shuffled order; one attempt, with the answers reviewed automatically afterwards) and the practice flashcards/quiz |
| Activities | `ACTIVITY` tasks, each with a submission box |
| Performance Tasks | `PERFORMANCE_TASK` tasks, with an optional file attachment |
| My Grades | Everything submitted, with score and feedback once graded |

The student's initials (top right) open a menu with **Profile management** (edit name/email, pick an avatar colour; username, grade and section are shown read-only) and **Log out**. Students cannot change their own password after the first sign-in; the teacher resets it.

New or reset accounts must change their default password before anything else
works (enforced on the server, not just the UI). A notification bell shows new
content, grades and feedback. Students only see content for their own grade
(Grade 7–12) or marked "All grades".

**Teachers** get four tools from `/dashboard/admin`:

- **User management** — create students (an automatic default password is
  suggested), import a class from CSV, search and filter the directory, reset
  passwords, deactivate/reactivate, and delete accounts (which also removes
  their submissions and quiz results). Grades are limited to Grade 7–12. Each grade can be split into **class sections** (for example “Sampaguita”) that the teacher creates; picking a section is optional when adding a student, the CSV import accepts an optional `section` column, and the directory can be filtered by section.
- **Content studio** — write lectures, build quizzes, and set activities and
  performance tasks, each aimed at a grade level. Everything published can be
  edited or deleted afterwards. Quizzes support a time limit, a closing date and
  an option to shuffle questions and answer choices per student.
  Every student gets **one attempt** and sees the correct answers right after
  submitting. They cannot retake it themselves.
- **Grading center** — Activities, Performance tasks and Quizzes tabs, paged 50
  at a time and refreshed every ten seconds while the tab is visible. Late and
  resubmitted work is flagged, attachments can be downloaded, and a grade is
  refused if the student resubmitted while the teacher was grading. In the
  Quizzes tab the teacher ticks one or more students and presses **Allow
  retake**; that student can then take the quiz once more, and the retake score
  loses a random 1–5 percentage points.
- **Class analytics** — per-quiz averages, question-by-question analysis (which
  questions the class misses), per-student progress, and a gradebook CSV export.

## Sign-in and sessions

The session token (HMAC-signed, valid eight hours) lives in an **httpOnly,
SameSite=Strict cookie**, so page scripts cannot read it. Every request from the
app also sends an `X-Requested-With: salita` header, which the server requires
for any change made with the cookie. A `Bearer` header is still accepted for
scripts and tests. Signing out clears the cookie on the server, and changing or
resetting a password invalidates every token issued before it.

Login protections:

- Every credential failure returns the same message, and a dummy password check
  keeps timing even, so usernames can't be discovered.
- An account locks for 15 minutes after 3 wrong passwords (silently).
- Failures are also counted per IP (30 per 15 minutes, stored in MongoDB), so one
  person can't lock the whole class out for long, and it works on Vercel.
- Deactivated users are cut off immediately, since every request re-checks the DB.

Before deploying to Vercel, set private `AUTH_SECRET` and `MONGO_URI`
environment variables and redeploy. Never commit `.env` files. Production login
does not migrate legacy demo users; local-only migration needs
`DEV_TEACHER_PASSWORD` and `DEV_STUDENT_PASSWORD` in the ignored `server/.env`.
When Express is deployed separately from the client, set `CORS_ORIGINS` to the
trusted frontend origins.

## Limits and safety

- Server-side length caps on all submitted and authored text (submissions
  10,000 characters, feedback 2,000, short fields 200, quiz questions 500),
  mirrored in the database models and the form inputs. Points are whole
  numbers up to 1000.
- Lists are paginated (`?page=&limit=`, default 50, max 200).
- File attachments (performance tasks only): PDF, PNG, JPG, DOCX or TXT, up to
  1 MB, checked by their real contents, stored in MongoDB, and served with
  download-only headers.
- Quiz time limits, the one-attempt rule, retake unlocks and the retake penalty are enforced on the server, not the page. Shuffling happens in the browser and never affects scoring.
- Express applies request throttling, Helmet headers and a JSON body limit.
  Vercel adds browser security headers, but its serverless functions do not run
  Express middleware.

## Vercel deployment

Root Directory is `client`; the API lives in `client/api/` as serverless
functions. The project uses **11 of the 12** functions the Hobby plan allows, so
new routes are multiplexed into existing functions with query parameters and
rewrites in `client/vercel.json` instead of adding files:

| Function | Also serves |
| --- | --- |
| `api/words.ts` | `/api/health` |
| `api/tasks.ts` | `/api/content/lectures`, `/api/content/tasks` (and `/:id` for edit/delete) |
| `api/quiz.ts` | `/api/quizzes/*` (start, submit, results, analytics, edit/delete) |
| `api/submissions.ts` | `/api/submissions/me`, file upload and download |
| `api/auth/me.ts` | profile, password change, logout, notifications, live updates (`?action=events`, `maxDuration` 60 in `vercel.json`) |
| `api/admin/students.ts` | CSV import (`?action=import`), gradebook export (`?export=gradebook`), class sections (`?resource=sections`) |

## API reference

All responses use the envelope `{ success, data, error?, meta? }`; paginated
lists add `meta: { total, page, limit }`. "Signed in" means a valid session
cookie.

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/health` | Liveness check. `?deep=1` also pings the database. Public. |
| POST | `/api/auth/login` | Sign in; sets the session cookie. 401 on any failure, 429 when throttled. |
| GET / PUT | `/api/auth/me` | Current user / edit own name and email. |
| POST | `/api/auth/me?action=password` | Change password (issues a fresh cookie). |
| POST | `/api/auth/me?action=logout` | Clear the session cookie. |
| GET | `/api/auth/me?action=notifications` | Own notifications and unread count. |
| POST | `/api/auth/me?action=notifications-read` | Mark `{ ids }` or `{ all: true }` read. |
| GET | `/api/words`, `/api/milestones`, `/api/quiz` | Practice content. Signed in. |
| GET | `/api/content/lectures` | Lectures (students: their grade only). |
| POST / PUT / DELETE | `/api/content/lectures[/:id]` | Create, edit, delete. Teacher. |
| GET | `/api/tasks` | Activities and performance tasks. |
| POST / PUT / DELETE | `/api/content/tasks[/:id]` | Create, edit, delete. Teacher. |
| GET | `/api/quizzes` | Quizzes (teachers also receive correct answers, for editing). |
| POST / PUT / DELETE | `/api/quizzes[/:id]` | Create, edit, delete. Teacher. |
| POST | `/api/quizzes/:id/start` | Open a quiz (starts the clock; checks the due date and that the student has no attempt yet, or an unlocked retake). Student. |
| POST | `/api/quizzes/:id/retakes` | Unlock a retake `{ studentIds }` for students who already took it. Teacher. |
| POST | `/api/quizzes/:id/submit` | Submit answers; returns the score and the answer review (with `penaltyPercent` on a retake). Student. |
| GET | `/api/quizzes/attempts/me` | Own attempts, with review. Student. |
| GET | `/api/quizzes/results` | All attempts, paged. Teacher. |
| GET | `/api/quizzes/analytics` | Class and per-student analytics. Teacher. |
| GET | `/api/submissions/me` | Own submissions. Student. |
| POST | `/api/submissions` | Submit or resubmit `{ taskId, content, attachmentId? }`. Student. |
| POST | `/api/submissions?route=attachment` | Upload a file for a task. Student. |
| GET | `/api/submissions?route=attachment&id=` | Download a file (its owner or a teacher). |
| GET | `/api/admin/submissions` | Submissions, paged; `status`, `taskType`, `taskId` filters. Teacher. |
| PUT | `/api/admin/submissions/:id` | Grade `{ grade, feedback?, expectedSubmittedAt? }`; 409 if the work changed. Teacher. |
| GET | `/api/admin/students` | Directory, paged; `q`, `section` (grade), `classSection`, `status` filters. `?export=gradebook` returns a CSV. Teacher. |
| POST | `/api/admin/students` | Create a student. `?action=import` creates up to 10 from CSV rows. Teacher. |
| GET / POST / DELETE | `/api/admin/students?resource=sections` | List, add `{ grade, name }`, remove (`&id=`) class sections. Teacher. |
| GET | `/api/auth/me?action=events` | Server-sent events: tells the browser when new notifications arrive so screens refresh (each connection lasts about 50 s, then the browser reconnects; polling continues as a fallback). |
| PUT / DELETE | `/api/admin/students/:id` | Update details, reset password, change status / delete. Teacher. |

## Tests and CI

```bash
cd server && npm test      # node:test unit tests: scoring, parsing, cookies, tokens, CSV, uploads
```

`.github/workflows/ci.yml` typechecks and tests the server and builds the client
on every push and pull request.

## Design notes

The UI leans into a "night crossing" palette — deep indigo/teal background,
a single warm gold accent, a muted clay secondary — instead of a generic
light SaaS look, echoing the seafaring trade routes (and star navigation)
that first carried loanwords into the islands. Typefaces are Fraunces
(display) and Public Sans (body), loaded from Google Fonts in `index.html`.

Word histories are intentionally simplified for first-time learners.
Etymology in the Philippines is often genuinely debated among linguists
(see `Po`/`Opo` and `Bahala Na` in `server/src/data/words.data.ts`) —
the app hedges those with "likely" / "believed to" rather than asserting
a single settled origin.

## Pushing to GitHub

This workspace is ready to become a fresh repository:

```bash
git init
git add .
git commit -m "Initial commit: Salita — Filipino vocabulary & culture explorer"
git branch -M main
git remote add origin <your-repo-url>
git push -u origin main
```

`.gitignore` already excludes `node_modules/`, build output, `.env` files,
and editor cruft, so nothing generated gets committed.

## Extending the app

- **Real audio:** drop files under `client/public/audio/` and set
  `audioUrl` on the relevant `WordItem` in `server/src/data/words.data.ts` —
  the `AudioButton` component already handles the playable case.
- **More words/eras:** add entries to the arrays in `server/src/data/`;
  types will guide you (e.g. `category` only accepts the four known
  values), and quiz questions in `quiz.data.ts` can reference any
  `WordItem` by its `id`.
- **Persistence:** MongoDB stores users, authored learning content, submissions,
  grades, and quiz attempts. Keep `MONGO_URI` and `AUTH_SECRET` in deployment
  environment settings, not in source control.


## Update 6 notes (QA pass)

- Dates use one format everywhere (`client/src/lib/dates.ts`), deadline fields show your time zone, and a grade with a section reads “Grade 12 · Mabini”.
- Tasks show a notice when past due (late work is accepted and marked late) and keep an unsent draft in the browser.
- The student Quizzes tab no longer has Practice or the attempt table; “Review my answers” sits on each finished quiz card.
- Avatars: six colour presets for students and teachers (`avatar` on the user, saved through `PUT /api/auth/me`). Image uploads are not supported.
- Reactivating a deactivated account also lifts a sign-in lockout.

## Update 8 notes

**Delete these old files** (a zip can't remove them): `server/src/avatars.ts`, `client/src/lib/avatars.ts`, `client/src/components/profile/AvatarPicker.tsx`.

- **Profile picture**: colour presets are gone; students and teachers upload a photo (JPEG/PNG, resized to 256 px in the browser, max 200 KB, stored in MongoDB). Served through `/api/auth/me?action=avatar`.
- **Sample content removed**: the built-in sample activities/performance tasks are gone. "Test quiz" lives in the database: delete it in Content Studio → Published quizzes.
- **Student**: "Due next" list with countdown chips; bell notifications (new quiz/task, grade, feedback, "closes within 24 h"); quiz timer, autosave, flag-for-review and a review-before-submit screen; submission character counter, drafts, status line; sort/filter chips; lecture progress and reading time (saved in the browser); vocabulary pronunciation (browser speech), search and favourites (saved in the browser); streak and badges panel; voice recorder on activities and performance tasks (≤ 90 s, ≤ 1 MB); earlier versions and teacher comments with resubmit; quiz explanations after finishing.
- **Teacher**: quiz difficulty (Easy/Medium/Intermediate/Hard) and per-question explanations; Class Analytics keeps "Student Progress" and adds levels passed (70%+) and a "Needs attention" column (2+ failed tries in a level, or 2+ missed deadlines); question bank with topic/difficulty tags and random picks; rubric builder (up to 4 criteria) with per-criterion grading; draft/scheduled/published visibility plus bulk publish/draft/schedule/delete; grading tile badge, "awaiting grade" filter, "Save & next"; row-by-row CSV import report.
- **Vercel**: no new functions. New routes ride existing ones: `/api/auth/me?action=achievements`, `/api/content/bulk` (→ `/api/tasks?content=bulk`), `/api/quizzes/bank` (→ `/api/quiz?path=bank`). `client/vercel.json` now allows the microphone and blob audio.
- **Limits**: scheduled items are announced to students only when published through "Publish now"/bulk publish, not at the moment a schedule arrives. Reminders are generated when the bell is opened.

## Update 14 notes — student dashboard speed
- New `GET /api/auth/me?action=bootstrap` returns tasks, submissions, quizzes, attempts, notifications and achievements in one call (no new serverless function).
- The dashboard now draws straight from the remembered profile; the login cookie is re-checked in the background.
- Teacher pages and every student tab except the landing one load on demand; React is a separate cached chunk.
- Google Fonts no longer blocks painting (`client/public/fonts.js`).
- New indexes: Submission `{studentId, submittedAt}`, Quiz `{createdAt}` (created automatically on first connect).

## Update 15 notes
- Sign-in: a locked account now opens a pop-up ("Your account is locked" / "Wait for 15 minutes"). The server answers 423 for it.
- Quizzes: game mode only, auto-advance when the question bar runs out, no Back / Back to quizzes buttons, progress dots no longer clickable.
- User Management: Grade and Section removed; each student has a Difficulty (Easy default, Intermediate, Medium, Hard) that the teacher can change in the directory. CSV import takes an optional `difficulty` column.
- Students see quizzes that match their difficulty (quizzes with no tier show to everyone); lectures and tasks show to every student.
- Live updates: a change counter (`Signal` collection) is raised whenever quizzes, lectures, tasks, submissions or accounts change; the existing live stream (server-sent events) pushes it to open pages. Vercel functions cannot hold WebSockets, so the stream is what keeps pages in sync.
- Delete by hand (no longer used): `client/src/components/admin/SectionsPanel.tsx` (already removed from the zip's source, delete your old copy).

## Update 16 notes
- Student: level bar is on the Dashboard; Streaks & Badges are in Profile; Lectures shows only teacher-published lectures (the built-in vocabulary list is gone from that tab); quiz timer bar moves smoothly (animation frames); "Return to quizzes" works.
- Difficulty is now automatic: Easy, Medium, Hard (Intermediate removed; old Intermediate data counts as Medium). A student moves up one tier after finishing every quiz in their tier with a 75% average (`server/src/dashboard/progression.service.ts`).
- Lectures, quizzes and tasks carry a Difficulty (replacing Grade level); students see their own tier and below. Older items with no difficulty stay visible to everyone until edited.
- User Management: no difficulty dropdown, no CSV import/export buttons, numbered pages (10 per page) once there are more than 10 students.
- Analytics: no export button; the Quizzes section is replaced by a Student progress graph (lowest to highest). Progress = share of assigned quizzes passed.
- New date and time picker (`components/ui/DateTimePicker.tsx`) replaces the browser's date-time field in quizzes, activities, scheduling and bulk actions.
- No longer used, safe to delete: `components/admin/ImportStudentsPanel.tsx`, `lib/importRows.ts`, `components/ui/GradeSelect.tsx`.

## Update 17 notes — levels, tiers, quiz game, graded count
- **Level decides difficulty.** XP is now stored on the server (`User.xp`; `POST /api/auth/me?action=xp` with a unique key, so nothing counts twice). 250 XP = 1 level. Level 3 unlocks Medium, level 6 unlocks Hard (`LEVEL_XP`, `MEDIUM_UNLOCK_LEVEL`, `HARD_UNLOCK_LEVEL` in `server/src/difficulty.ts`). Students are promoted automatically, never demoted, and get a notification. The old "finish every quiz with 75%" rule is removed.
- XP a student earned earlier in the browser is sent once as `legacy-local` (capped at 2000) so nobody loses progress.
- **Strict gating.** Lectures, quizzes and tasks reach a student only at their own tier or lower. Content with no difficulty counts as Easy (it used to show to everyone), so Easy students never see Medium or Hard material.
- **Lectures tab** now has one section per unlocked tier (newest tier first) plus a locked hint for the next tier.
- **Quiz game:** power-ups (Time boost +8s, Double XP, Combo shield; one of each to start, another earned every 3 answers in a row), streak banners at 3/5/8 with a flash and sound, pop/shake animations (respect reduced-motion). Correct answers stay hidden while playing, so there is no 50/50 power-up.
- **Graded work:** counts one entry per quiz (retakes folded into the best attempt, quizzes that no longer exist are ignored) and one per graded task. My Grades now lists quizzes too, once each.
- Redeploy both the app and the server.

## Update 18 notes — analytics trajectory, studio filter, quiz timer
- **Quiz timer:** when the bar runs out the quiz always moves on. A picked option is already saved the moment it is clicked, so it counts as submitted; with no pick the question is marked unanswered. (Before, a question you had already answered did not advance when time ran out.)
- **Student dashboard:** the "Lectures and vocabulary" card is gone (Lectures is still in the tabs).
- **Content Studio → Published lectures:** All / Easy / Medium / Hard filter and numbered pages, 6 per page.
- **Class analytics:** the bar graph is replaced by a smooth multi-line chart (`components/analytics/TrendChart.tsx`). One line per student, weekly for the last 12 weeks; each week combines quiz attempts and graded tasks. Switch between **Average score** and **Pass rate (70%+)**; the dashed white line is the class average. Weeks with no results are skipped, so a line joins the weeks that have data. With more than 8 students the chart starts on "Needs attention" (switch to Everyone).
- **Student table:** Difficulty column removed. Added a Trend arrow. **Needs attention** is now automatic: 14+ days with no quiz or task (a new account gets the same 14-day grace), scores dropping 10+ points over the latest weeks, repeated fails, or missed deadlines. Click a row (or a line / legend name) to open the student's detail panel and isolate their line; click again or Close to go back.
- Data comes from `getTeacherAnalytics` (`weeks`, and per student `trend`, `trendDirection`, `lastActiveAt`) — no new endpoint or serverless function.
- Limits: not run in a browser; the trend only covers the last 12 weeks, and a student with a single week of data shows as dots without a line.

## Update 19 notes — Student QA audit fixes
- **H1 XP:** the "up to 80 XP" copy was wrong. A lecture pays 5 XP per new card after the first, 25 for a correct checkpoint and 20 for finishing, so a 5-card lecture is 65 max; the card now shows the real maximum, and the completion screen lists a breakdown. XP is paid once per lecture (server ignores repeats); a replay says so and shows no XP. The Finish button can't fire twice.
- **H2 loading:** Lectures now show skeleton cards until the first fetch ends, and a "Try again" error state; My Grades waits for both tasks and quizzes. (Activities, Performance tasks and Quizzes already had loaders; the hook no longer reports "loaded" before a session exists.)
- **H3 checkpoint:** answer options are shuffled once per lecture journey. Before, any re-render (e.g. XP arriving) reshuffled them. Answers are graded by text, not position, so grading itself was not wrong.
- **H4 badges:** "X cleared" counts a quiz with no difficulty as Easy (same rule as gating) and now shows progress (passed/total). The screenshot showed an older "All grades" quiz.
- **H5:** completion text sits above the confetti on its own backing.
- **UI/UX:** Back button is now bordered; story/origin cards use larger type and context; "Lecture card 2 of 5" label; My Grades has Activities, Performance tasks and Quizzes sections with empty rows; level bar shows "N / 250 XP to Level X" and the streak; badges show progress bars; Review panel has a Retake button when the teacher has opened a retake; avatar picker states and enforces a 5 MB limit.
- Already existed: task draft autosave ("Draft saved in this browser") and Remove picture.
- Not done: per-level rewards / intermediate unlocks (needs a design decision) and per-question difficulty tagging (long-term).

## Update 20 notes — floating chat (student ↔ teacher)
- **Where:** a round chat button fixed bottom-right (24 px; 16 px on phones) on every signed-in student and teacher page, with an unread badge. It opens a panel; on phones the panel is a bottom sheet (85% of the screen height). Controls: **–** minimize (shrinks to a small bar, still shows unread), **✕** close (back to the button), Esc minimizes. Open/minimized state and unsent drafts are kept while you move between pages' tabs and switch conversations.
- **Student:** one conversation, "Your teacher". **Teacher:** an inbox of all students (unread first, then most recent; search by name), open one to reply, ← to go back. Any teacher can read and answer any student's conversation (shared inbox), and a teacher can also start a conversation.
- **Real time:** messages arrive through the existing live stream (`/api/auth/me?action=events`) as a separate `chat` event, so a message refreshes only the chat, not every page. Vercel can't hold WebSockets, so this is server-sent events with a ~2 s check; if the stream is down the widget polls about every 30 s.
- **No new serverless function** (still 11 of 12): `GET/POST /api/auth/me?action=chat | chat-send | chat-read`. New collection `chatmessages` (indexes are created automatically). Counters `chat:<studentId>` and `chat:teachers` live in the existing `signals` collection.
- Rules: up to 1000 characters per message, 30 messages per minute per person, the latest 100 messages of a conversation are loaded. Messages show sender, time, and auto-scroll to the newest. Enter sends, Shift+Enter adds a line.
- Not included: file attachments, typing indicators, "seen" ticks for the sender, message deletion, or push/email alerts when the app is closed.
- Redeploy both the app and the server.

## Update 21 notes — lecture → quiz prerequisites
- **Teacher (Content Studio → Build quizzes):** new "Required lectures" box. Tick specific lectures and/or "Require every <difficulty> lecture" (covers lectures published later at the quiz's tier). Only lectures at or below the quiz's difficulty are offered, so a quiz can't be locked behind something its students can't see. The quiz list shows "🔒 needs lectures". Fields: `Quiz.requiredLectureIds`, `Quiz.requireTierLectures`.
- **Student:** a quiz with unfinished lectures stays in the Quizzes list as a locked card (no questions are sent) that names the lectures left, "2 of 3 done", and a "Go to lectures" button. Finishing the last lecture opens it: the lecture's completion screen shows "🔓 A quiz just unlocked!" with a Go to quizzes button, a notification "Quiz unlocked" arrives, and an open Quizzes page updates live with a "🔓 Ready!" badge and a banner.
- **Server enforcement:** `startQuiz` and `submitQuizAttempt` both run the prerequisite check (`whyBlocked` → `prerequisiteBlock`), so a locked quiz can't be started or submitted through the URL or API (403 "Finish the required lectures first…").
- **What counts as completed:** finishing the lecture journey calls `POST /api/auth/me?action=lecture-complete` (stored in the new `lecturecompletions` collection). Lectures already finished since update 17 count automatically (their XP key); lectures only remembered in the browser are sent once when the student opens Lectures. Manual "mark read" does not exist, so the only way is the journey. Existing quizzes have no prerequisites and behave as before.
- Limits: completion is reported by the app when the journey is finished, so a determined student could call that endpoint directly (same as XP); the server cannot prove someone read a lecture. Lectures that are deleted, drafted or above the student's tier are ignored, so a quiz never stays locked on something unreachable. No new serverless function (still 11 of 12). Redeploy app and server.

## Update 22 notes — Student quizzes list refactor

- **Three ordered sections:** Available → Locked → Completed (each with a count).
- **Available:** uniform 2-column grid (`grid-cols-1 md:grid-cols-2`), equal-height image-free cards: title, chips (difficulty, question count, "10+ XP per answer"), a Last-score bar, and one button (Start / Continue when a saved draft exists / Start retake). Closed quizzes show a disabled "Quiz closed".
- **Pre-start screen:** clicking Start opens a briefing with the description, time limit, seconds per question, closing date and retake note. The timer only starts on "Begin quiz".
- **Locked:** compact rows: lock badge, title, progress bar "X of Y lectures", and a button "Continue with “<next lecture>”" that opens that lecture's journey directly (via `sessionStorage` key `salita.openLecture`, read by `AuthoredLectures`).
- **Completed:** one-line rows: title, score, completion date, "Review answers".
- **Score bar:** new `components/quiz/ScoreBar.tsx` (fill = score; green ≥75, gold ≥50, red below; empty track with "—" before the first attempt).
- **Chat button:** now a labelled pill ("Ask teacher" for students, "Messages" for teachers) on sm+ screens; on phones it stays a round icon with a hover/focus tooltip and an aria-label.
- Client-only change; no server or function-count changes. Not run in a browser here.

## Update 23 notes — Login split, pagination, grading loader, analytics timeframe, teacher profile

- **Login:** `/login` is now students only (no Teacher toggle). Teachers sign in at **`/teacher/login`** (same form, teacher wording, link back to student sign-in). The server already checks the role, so teacher credentials entered on the student page are rejected with the usual generic error, and vice versa. `ProtectedRoute` sends signed-out visitors to the login page for the route's role (teacher pages → `/teacher/login`) and sends a signed-in user of the wrong role to their own dashboard. Teacher sign-out returns to `/teacher/login`. Helpers: `loginPathFor`, `TEACHER_LOGIN_PATH` in `auth/routes.ts`. The teacher URL is not linked from the student page; bookmark it.
- **Lectures (student):** 12 per page with Prev / numbered / Next. Pages follow the existing order (hardest unlocked tier first); each page shows the tier headings that have lectures on it. Opening a lecture through "Continue with…" or a locked-quiz link works from any page.
- **User management:** 6 students per page (was 10).
- **Grading center:** skeleton table while a tab loads (first load and every tab switch, including Quizzes), and tab badges show "…" until the counts arrive, instead of flashing "No submissions yet".
- **Class analytics → Learning trajectory:** Day / Week / Monthly buttons. Day = last 14 days, Week = last 12 weeks, Month = last 6 calendar months. The server (`GET /api/quizzes/analytics?granularity=day|week|month`) re-aggregates results into those buckets; the chart's X-axis labels, tooltips and the student detail table follow. "Scores are dropping" and the needs-attention flags keep using weekly results whichever view is chosen. Note: with Day view most students will have scattered points rather than lines, because few results fall on consecutive days.
- **Teacher profile:** new page `/dashboard/admin/profile` (tile on the teacher dashboard, and a "Manage profile" button under the avatar menu): change name, email, profile picture, and password (same rules as students). Username is fixed. Uses the existing profile/avatar/password endpoints, so no new server routes (still 11 of 12 functions). Redeploy app and server.
- Not run in a browser or against the database here.

## Update 24 notes — Login polish, student overflow, lecture filters, teacher lecture search

- **Login (both views):** a Student / Teacher toggle (real links to `/login` and `/teacher/login`, `aria-current`) replaces the old "Teacher access" pill, plus reciprocal "Not a student? / Not a teacher?" links. Buttons read "Sign in as student" / "Sign in as teacher". The teacher page says to contact the system administrator for resets or new accounts. Errors appear in an `aria-live="polite"` region with neutral wording, **"Invalid username or password."** (the server message was changed to match, so it no longer mentions roles or the lockout). Password field: dynamic aria-label plus `aria-pressed`, `autocomplete` attributes, Enter submits, paste untouched, inline "Caps Lock is on" warning, visible focus ring on the submit button, tighter vertical spacing for 1366×768.
  - **Attempts left:** the server deliberately never says how many tries an account has (that would reveal that the username exists). The "N attempts left" line is therefore counted in the browser from this page's failed tries and is shown identically for every username. After the 3rd real failure on an existing account the existing lockout dialog still appears. It is a hint, not a server guarantee.
  - This reverses the earlier "student page has no teacher option" request on purpose, because the new spec asks for role switching without editing the URL. If you want the teacher link hidden again, remove the `<nav aria-label="Sign in as">` block and the "Teacher sign in" link in `LoginPage.tsx`.
- **Student overflow:** quiz review (question header wraps, option label `min-w-0` + `break-words`, badge wraps, "Correct answer · your answer" is one label), XP/level card (text block has a minimum basis so it can't collapse into a narrow column; streak badge wraps), lecture cards (title and badges wrap inside the card), "Review answers" panel header, page root `overflow-x-hidden`, and `pb-24` at the bottom of the student page and lecture list so the floating chat button never covers the last card.
- **Lectures filters:** Level (All / the tiers you have unlocked) and Topic (All / Greetings / Food / Values / Phrases). Filters run over the full list first, then 12 per page; the label is computed from the filtered total ("Showing 1–12 of 30", "13–24 of 30", "25–30 of 30"); changing a filter returns to page 1; no-match state with "Clear filters". Filtering is client-side, since the lectures endpoint already returns the student's whole visible set.
- **Content Studio → Write lectures:** search box matches title, translation, topic, phonetic and historical-context text; works together with the difficulty filter and pagination; clear-search shortcut when nothing matches.
- Client changes plus one server string; no new functions. Not run in a browser here; please check the login page at 1366×768 and the lecture cards at phone width.
