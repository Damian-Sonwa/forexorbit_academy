# Free text lesson preview: implementation report

Date: 2026-12-11. Worktree `forexorbit_academy-perf` (on top of `origin/master` `b1499b4`, with the other uncommitted fixes in this worktree). **Nothing is committed, pushed or deployed.** No production database, index, environment variable, payment or role setting was changed. No video, no new dependency.

## Summary

Each published course gets a public page at **`/courses/<id>/preview`** that shows the opening of one real lesson, cut from the stored lesson on the server, followed by an honest sign-up section that returns the new student to the course. The page needs no account. Nothing beyond the preview leaves the server. The preview is recomputed from the lesson on every request, so instructor edits flow through. A course without suitable written content gets no preview and is flagged for review; nothing is invented.

## Update (2026-12-11): the preview is the lesson overview

At the owner's request:
- **Boundary:** the preview now ends after the lesson's **"What you will learn"** list (also matched: "In this lesson", "Learning objectives", "Overview"). Without such a heading, the opening before the first level-2 section is shown. A lesson with neither is flagged for review.
- **The 21 real lessons:** all 21 now preview exactly three blocks (the opening line, the heading and the list), 43–129 words, ending after "What you will learn". Every Part, Summary, Practice and Final quiz is listed as still to come, titles only. The earlier 30–42% table below is superseded.
- **The continuation card**, organised as a teacher plans a lesson:
  - **Step 1 · Learn it:** the lesson's parts in order, about N minutes of reading.
  - **Step 2 · See it explained:**
    - clear explanations with worked examples;
    - chart illustrations (only if the lesson has images);
    - "Selected video walkthroughs that show the ideas in action" (only if the course has video blocks; worded so they are not claimed as the academy's own);
    - practice questions with answers, and a short quiz (only if the lesson has those sections).
  - **Step 3 · Put it to work:** the practice desk with virtual funds, an instructor review of practice trades, and the next lesson's title.
  - **The sign-up.**
- **What the server sends:** `support` holds counts and titles only: videos in the course, images in the lesson, practice and quiz flags, and the next lesson's title.
- **Header:** the percentage bar is replaced by "Free: the lesson overview".

## 1. Existing lesson architecture

| Part | Where | Notes |
|---|---|---|
| Courses | `courses` collection; `status` (`draft`, `in_review`, `published`, `archived`), `modules[]` (`id`, `title`), `category`, `difficulty`, `assets[]` | Public visibility: `publicCourseFilter()` (`lib/course-lifecycle.js`), the catalogue's rule |
| Lessons | `lessons` collection; `courseId`, `moduleId`, `order`, `title`, `contentFormat: 'blocks'`, `blocks[]`; older lessons keep HTML in `content` and `description` | Course order: `curriculum()` / `curriculumOrder()` in `lib/course-content.js` |
| Written content | Blocks (`lib/course-content.js` `BLOCK_TYPES`): `text` (Quill delta `ops`: paragraphs, lists, headings, bold, links), `heading` (levels 2–4), `table`, `callout` (note, tip, caution, key point), `image` (public URL), `code`, `divider`; plus `video`, `file`, `link`, `legacy` (pre-builder HTML) | `lessonBlocks(lesson)` reads either format |
| Rendering | `components/course/LessonBlocks.tsx` (students, builder preview), `LessonHeader.tsx` (heading, size, tagline) | Legacy HTML is sanitized in the browser (`lib/html-sanitizer.ts`); on the server it is escaped |
| Full-lesson access | `GET /api/lessons/[id]` (`withAuth`), `lib/course-lesson-list.js readLessonDetail`: session, enrolment / entitlement (`priceCourseLessons`, `loadCourseEntitlement`) and role checks; `presentLessonRead` hides `content`, `blocks` etc. from locked reads | Unchanged |
| Existing "free preview" | `lesson.isFreePreview`: the **whole** lesson opens to any **signed-in** user before purchase | Unchanged; the new feature is separate (public, partial) |
| Catalogue and SEO | `pages/courses/index.tsx` (cards), `lib/public-catalog.ts`, `lib/seo.js` (robots, sitemap, noindex header rules), `pages/api/seo/[file].ts` | Extended |
| Sign-up | `pages/signup.tsx` (`?next=`, `?role=`), `POST /api/auth/signup` (students: email verification), `pages/verify-email.tsx`, `pages/login.tsx` (honours `next`, onboarding via `onboardingHref(next)`), Google sign-up (`next` already carried) | Email sign-ups lost `next` at verification; fixed |
| Lesson content source | `course-lessons/<topic>/lesson.json` (21 written lessons with `import.js`, illustrations and quizzes; untracked, in the main worktree) is what the owner imported into production through the builder | Used here only to check boundaries locally; the feature reads the database |

## 2. How the preview is made (`lib/lesson-preview.js`)

- **Source lesson:** the course setting can pin one. Otherwise it is the first of the first three lessons, in course order, that qualifies. A short welcome note is skipped, not shown.
- **Boundary:** lessons are read as sections: the opening, then one section per level-2 heading ("Part 1: …").
  - Whole sections are taken until the preview reaches about **30%** of the lesson's words, and never more than **45%**.
  - **Summary, recap, practice, answers and quiz** sections are never included, and they end the preview.
  - If a single section is too long, it is cut at the end of a **paragraph or list item**, with formatting kept. A trailing heading, or a line that introduces something cut off (ending in ":"), is dropped.
- **Text only:** video, file and link blocks are left out. Older HTML lessons are cut between top-level elements (paragraph, list, table, heading).
- **No fabrication:**
  - A lesson under **400 words**, or one whose preview would be under **120 words**, gets no preview, and the course is reported for review.
  - A pinned lesson that cannot be previewed is reported, never silently replaced.
  - The course description is never used.
- **Regeneration:** computed from the stored lesson each time it is served, so there is no copy to go stale and nothing is written.

## 3. Courses and source lessons

**Production:** I have no access to the production database, so the production list cannot be produced here, and the course grouping there is unknown to me. Run the read-only report, which uses the same code as the site:

```
PREVIEW_REPORT_MONGO_URI=<read-only user's connection string> PREVIEW_REPORT_DB=<database> node scripts/text-preview-report.js
```

It lists, for every course:
- whether the course is public;
- whether it has a preview, has it switched off, or needs review;
- the source lesson;
- words previewed out of the lesson total, and the share;
- the last section included and where students continue;
- the reasons for any review.

**The lessons in `course-lessons/`:** all 21 were checked as if each opened a course. Every one qualifies, and every boundary falls at the end of a whole section:

| Lesson | Words | Preview | Blocks shown | Ends after | Students continue at |
|---|---|---|---|---|---|
| Advanced Candlestick Patterns | 1400 | 544 (39%) | 17/46 | Part 3: Piercing Line and Dark Cloud Cover | Part 4: Tweezer Bottoms and Tops |
| Introduction to Algorithmic Trading | 1685 | 513 (30%) | 17/59 | Part 3: Scalping and algorithmic trading | Part 4: Stop-loss in algorithmic trading |
| Backtesting a Strategy | 1617 | 525 (32%) | 20/56 | Part 3: Manual backtesting with bar replay | Part 4: Automated backtesting |
| Candlestick Patterns | 1314 | 419 (32%) | 18/49 | Part 3: Engulfing patterns | Part 4: Indecision and continuation |
| Chart Patterns | 1300 | 420 (32%) | 12/50 | Part 3: Double Tops and Double Bottoms | Part 4: Triangle patterns |
| Understanding Currency Pairs | 1414 | 478 (34%) | 20/58 | Part 2: The three categories of pairs | Part 3: Essential terms |
| Trade Entries and Exits | 1446 | 614 (42%) | 19/51 | Part 4: The retest entry | Part 5: The exit point |
| Fibonacci Retracements and Extensions | 1204 | 386 (32%) | 18/51 | Part 2: Fibonacci retracement | Part 3: Fibonacci extension |
| Introduction to Forex | 1118 | 340 (30%) | 9/33 | Part 2: The size of the Forex market | Part 3: How the Forex market works |
| Pips, Lots, Leverage and Trading Costs | 1148 | 469 (41%) | 17/45 | Part 3: Lot size | Part 4: Leverage and margin |
| Position Sizing | 1273 | 416 (33%) | 12/51 | Part 3: The four things you need | Part 4: The position-sizing formula |
| Reading Forex Charts | 1034 | 400 (39%) | 16/41 | Part 2: The three main chart types | Part 3: Understanding candlesticks |
| Risk Management | 1361 | 567 (42%) | 21/51 | Part 3: The stop-loss | Part 4: The take-profit |
| Mastering the Risk-Reward Ratio | 1155 | 373 (32%) | 13/44 | Part 2: Ratio and win rate work together | Part 3: Calculating your ratio |
| The Simple Moving Average | 1146 | 392 (34%) | 15/46 | Part 2: Common SMA periods | Part 3: Using the SMA to identify trends |
| Managing Stop-Loss and Take-Profit | 1431 | 473 (33%) | 16/49 | Part 2: The take-profit | Part 3: Protecting gains |
| Support and Resistance | 1161 | 405 (35%) | 11/40 | Part 3: Role reversal | Part 4: Psychological levels |
| Swing Trading | 1290 | 546 (42%) | 15/42 | Part 3: Strategy 2, the box breakout | Part 4: Strategy 3, counter-trend |
| Technical Indicators: RSI and MACD | 1245 | 512 (41%) | 16/48 | Part 3: The Relative Strength Index (RSI) | Part 4: MACD |
| Trading Psychology | 1443 | 447 (31%) | 17/47 | Part 4: Accepting risk | Part 5: Loss aversion |
| Trendlines and Channels | 1239 | 389 (31%) | 11/43 | Part 3: The rule of three | Part 4: Breakouts and retests |

**Needs review:** none of these 21. The development seed's lessons (one HTML paragraph each, 30–60 words) would be flagged as too short; the tests check this. Any production course whose opening lessons are short, video-only or empty will be flagged by the report rather than previewed.

## 4. Changes

### Backend

| File | Change |
|---|---|
| `lib/lesson-preview.js` (+ `.d.ts`) | The preview engine (section 2), `choosePreview`, `loadCoursePreview` (published courses only; returns course card, outline titles and preview blocks only), `listPublicPreviews`, `previewStatus` (builder), `previewDescription`, `previewCanonicalUrl` |
| `pages/api/courses/[id]/preview.ts` | `GET`, public: the preview or 404 |
| `pages/api/courses/previews.ts` | `GET`, public: course ids with previews and the source lesson title (catalogue links), cached 60 s per process |
| `lib/course-content.js` `checkCourseDetails` | `textPreview: { enabled: boolean, lessonId: string \| null }`, validated; saved by the existing course update route under its existing ownership and draft rules |
| `lib/course-curriculum.js` | The builder payload carries `textPreview` (status from the saved lessons) |
| `lib/seo.js`, `pages/api/seo/[file].ts` | Sitemap lists `/courses/<id>/preview` for courses with a preview; `/courses/*/lessons/` disallowed in robots.txt and served with `X-Robots-Tag: noindex, nofollow` |
| `pages/api/auth/signup.ts`, `lib/email.ts` | Signup accepts an internal `next` (validated by `safeNextPath`); the verification link carries it in the URL fragment beside the token |
| `scripts/text-preview-report.js` | Read-only report (section 3) |

### Frontend

| File | Change |
|---|---|
| `pages/courses/[id]/preview.tsx` | The public reading page, server-rendered (section 6) |
| `components/builder/CoursePanels.tsx` `FreePreviewPanel`, `pages/builder/[courseId].tsx` | Publish tab:<br>• on/off switch;<br>• source lesson (automatic or a chosen lesson);<br>• live result, e.g. "Introduction to Forex: 340 of 1118 words, ends after Part 2", or "Needs review" with reasons;<br>• link to the public page once published |
| `components/CourseCard.tsx`, `pages/courses/index.tsx` | "Read a free lesson: <lesson>" on catalogue cards that have a preview (not shown once enrolled) |
| `pages/signup.tsx`, `hooks/useAuth.tsx`, `pages/verify-email.tsx` | `next` sent with the signup; `?role=student` preselects Student (still changeable); the verify page forwards `next` to sign-in |

## 5. Sign-up flow from a preview

1. **The CTA** "Continue learning: create your free account" (on phones, "Create your free account") opens `/signup?next=/courses/<id>&role=student`. The secondary link "Already have an account? Sign in" opens `/login?next=/courses/<id>`.
2. **Sign-up with email:** the verification email links to `/verify-email#token=…&next=/courses/<id>`. After verifying, "Sign in" goes to `/login?verified=1&next=…`. After sign-in, a new student completes the required onboarding (`onboardingHref(next)`) and then lands on the course.
3. **Sign-up with Google:** `next` is carried as before.
4. **No access is promised.** The copy says the full lesson, its quiz and the rest of the course open once the student is enrolled, and that a paid course shows its price before payment. Enrolment and payment are unchanged.
5. **Signed-in visitors** see "Go to the course" instead of the sign-up.

## 6. The experience

Revised on 2026-12-11 for a tidier layout on desktop and phones.

- **Header, every width:**
  - the breadcrumb (Courses › course › Free preview);
  - FREE PREVIEW, category and level chips;
  - "From the course …";
  - the lesson heading (Lesson 1 of 6 · module · title, at the author's chosen size and tagline);
  - the lesson length and the number of lessons in the course;
  - a progress bar: "Free: the first 30% of this lesson", with the rest marked as locked.
- **Reading column:**
  - at most 42rem wide, using the student lesson renderer (lists, tables and callouts styled as for students);
  - a light fade where the preview stops; the last line stays readable.
- **The gate:** one panel under "The lesson continues". It holds:
  - a numbered list of the sections still to come (titles only, each with a lock), with Summary, Practice and Quiz tagged Recap, Exercises and Quiz;
  - "About N more words";
  - the "Continue learning" sign-up on a soft brand tint, with honest copy and "Already have an account? Sign in" (no access promised).
- **Desktop (1440 px):** a sticky right-hand course card holds:
  - the course title, lesson count, level and category;
  - what an account includes;
  - "Create your free account" and the sign-in link;
  - the course outline, with the preview lesson marked FREE and the others locked.
- **Phones and tablets (up to 1024 px):**
  - a single column;
  - the outline folds into one "Course outline" row that opens on tap;
  - a slim bar ("Enjoying the lesson? Continue") slides up from the bottom once the reader is past the header, and steps aside while the gate's own sign-up is on screen;
  - the CTA label shortens to "Create your free account".
  - No horizontal overflow was measured at 390, 820 or 1440 px.
- **Themes:** light and dark both checked.
- **Rendering:** server-rendered, so the preview reaches visitors and search engines without JavaScript. Older HTML lessons render after hydration.
- **Page metadata:**
  - `<title>`: "<lesson>: free preview from <course> | FX Orbit Academy";
  - description: the lesson's first sentences;
  - canonical: `<APP_ORIGIN>/courses/<id>/preview`;
  - Open Graph tags.
- **How it was checked:** screenshots of the real page component rendered with the real "Introduction to Forex" lesson and the built CSS. The site header and footer were stand-ins; a live server was not used.

## 7. Security and access control

| Check | Result |
|---|---|
| The public response contains only the preview | Test: text from later sections, the summary, practice, other lessons and the lesson description is absent from the JSON and the HTML |
| Drafts, review, archived and unknown courses | 404 (`publicCourseFilter`) |
| Full lesson | `GET /api/lessons/[id]` unchanged (`withAuth`, enrolment and roles); a locked lesson read still carries no `content` or `blocks` |
| No front-end truncation | The cut happens in `lib/lesson-preview.js` on the server; the page props hold only the preview |
| The preview route touches no auth, enrolment or payment code | Test |
| Course setting | Saved through the existing course update route: owners only, instructors while draft, admins any time |
| Redirects | `next` is validated with `safeNextPath` on the client and the server; the email link refuses external and protocol-relative paths |
| Roles, approval, enrolment, payment | Not changed |

## 8. Tests

- **New: `tests/lesson-preview.test.js` (12 tests).**
  - **Preview construction:**
    - the preview is a prefix of the lesson's own blocks, unchanged;
    - 25–45% of the words, ending at a section boundary;
    - never the summary, practice or quiz;
    - a long section is cut at a paragraph, formatting kept, never on a dangling colon;
    - short or video-only lessons are flagged;
    - older HTML lessons are cut between elements.
  - **Source lesson:** automatic, pinned, missing and switched-off choices.
  - **Access:**
    - published versus draft;
    - the API route answers without a session and refuses other methods;
    - full lessons stay protected.
  - **Course setting:** validated and saved through the existing route.
  - **Sign-up context:** carried through every step.
  - **SEO:** robots, noindex, sitemap, canonical and description.
  - **Rendering:** label, heading, opening, what is still to come, the CTA link and the outline.
- **Updated:** `tests/account-revocation-email-verification.test.js` and `tests/google-oauth.test.js`, for the optional `next` parameter (the fragment token is still required).
- **Results:**

| Check | Result |
|---|---|
| `npm test` | 1,494–1,495 of 1,496 pass. The only failures are the known date-dependent `phase-11` test (also failing on `origin/master`) and, in one run, a timing-sensitive `phase-14` push-device test that passes 3 of 3 when run alone |
| `npx tsc --noEmit` | Pass |
| `npx next build` | Pass. `/courses/[id]/preview` is 6 kB of page code (176 kB first load) |

## 9. Outstanding

1. **Production list.** Run `scripts/text-preview-report.js` with a read-only user to see each production course's source lesson and boundary, and any course needing review.
2. **Live check.** Once deployed, open `/courses/<id>/preview` signed out on a phone and a desktop, and complete one email sign-up from it to confirm the return to the course.
3. **Course detail page.** `/courses/<id>` needs sign-in, so the catalogue card link and the sitemap are the entry points. A preview link on the signed-in course page could be added.
4. **Catalogue list cache.** The list of courses with previews is cached for 60 s per server process, so a newly published or unpublished course appears or disappears from the catalogue links within a minute. The preview page itself is never cached.
