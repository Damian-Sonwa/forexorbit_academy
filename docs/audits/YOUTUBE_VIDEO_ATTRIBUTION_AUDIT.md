# YouTube video attribution: audit and implementation

Branch `feat/video-attribution` (worktree `forexorbit_academy-video-credit`), off `origin/master` 544b285, 2026-12-18. Not committed, pushed or deployed. No production data or settings changed.

## 1. How videos were integrated before

| Path | What it does |
|---|---|
| `lessons.blocks[]` `{ type: 'video', url \| assetId, caption }` | Course-builder lessons. Checked by `checkBlock()` in `lib/course-content.js` (fields copied one by one, so unknown fields are dropped on save). |
| `lessons.videoUrl` | Lessons saved before the builder; `legacyBlocks()` turns it into a video block at read time. Also written by the older instructor dashboard editor. |
| `components/course/LessonBlocks.tsx` → `VideoBlock` | The one renderer for the lesson page, the builder's student preview, AI proposals and saved (offline) lessons. Uploaded files play in `<video>`; linked videos go to `components/VideoPlayer.tsx`. |
| `components/VideoPlayer.tsx` | `react-player`; YouTube via `youtube-nocookie.com`, Vimeo with Do Not Track; consent gate for third-party players (Cookie Policy). |
| `lib/video-host.ts` | Detects YouTube and Vimeo for the consent gate. |
| Link blocks / legacy `resources` of type `video` | Shown as links, not embeds. Out of scope (no player). |
| Rich text and legacy HTML | The sanitizer (`lib/html-sanitizer.ts`) does not allow `iframe`, so no video can be embedded in text. |

**No title, channel name, creator or channel URL was stored anywhere.** Providers supported: YouTube, Vimeo, uploaded files, direct video links.

Files audited: the above, plus `pages/api/lessons/[id].ts`, `lib/course-lesson-list.js`, `lib/lesson-documents.js`, `lib/account-access.js` (lesson read/update decisions, `PROTECTED_LESSON_KEYS`), `pages/api/courses/[id]/builder.ts`, `lib/course-curriculum.*`, `components/builder/*` (`BlockEditors`, `LessonEditor`, `AiAssistantPanel`), `components/course/LessonPreview.tsx`, `pages/courses/[id]/preview.tsx`, `pages/saved.tsx`, `lib/offline-lessons.ts`, `lib/lesson-preview.js`, `lib/lesson-ai.js`, `lib/lesson-generation.js`, the seed scripts, `lib/app-database-role.js`, the admin portal (`AdminShell`, `lib/admin-portal.js`, `lib/admin-route.ts`).

## 2. Design decision: a `videoCredits` collection

Credits belong to a video, not to a lesson, and at least five code paths rewrite lesson documents (builder autosave, AI apply, lesson generation, duplication, the older instructor editor). Storing the credit inside the video block would have meant changing every one of them, and any one could silently drop a credit. So credits live in a new collection, one document per YouTube video:

```
videoCredits  _id 'youtube:<videoId>'
  provider 'youtube', videoId, title,
  creatorName, creatorChannelUrl, originalVideoUrl,
  attributionSource  'existing_metadata' | 'youtube_oembed' | 'manual' | null
  attributionVerified boolean
  lookup { status 'found' | 'unavailable' | 'error', httpStatus, checkedAt }
  updatedAt, updatedBy
```

No lesson document, video id, URL or embed changes. No migration.

## 3. Attribution rules (as briefed)

1. **Existing data:** a stored credit is used as is. None existed before this change.
2. **YouTube oEmbed** (`https://www.youtube.com/oembed?url=…&format=json`, the official endpoint, no scraping): `author_name` → creator, `author_url` → channel (kept only if it is a youtube.com channel address), `title`. HTTP 400/401/403/404 → *unavailable* (no such video, private, not embeddable or removed). Other failures → *error*, retry later.
3. **Manual:** admins and the Super Admin edit name, channel link and original video link.
- An oEmbed answer **never replaces** a manual or existing-data credit (it may only add a missing title).
- Nothing is derived from titles, thumbnails or the person on screen.
- An unknown creator shows *"Educational content by the original video creator"*; the box never disappears, and "View original video" falls back to the embedded video's own YouTube page.
- Channel links are re-checked when shown: only `youtube.com/@handle`, `/channel/UC…`, `/c/…`, `/user/…`; anything else is not linked.

## 4. What changed

**Server**
- `lib/youtube-id.js` (new): video id parsing shared by browser and server.
- `lib/video-credit.js` + `.d.ts` (new): credit view, oEmbed client, merge rules, manual saves with audit, lesson credits, inventory.
- `pages/api/lessons/[id].ts`: the lesson read adds `videoCredits` (only for a lesson the member may open; a failed read gives placeholders, never a failed lesson).
- `pages/api/courses/[id]/builder.ts`: same for the builder, so the student preview matches.
- `pages/api/admin/video-credits/index.ts` (GET inventory), `lookup.ts` (POST oEmbed, max 50 per call, export rate limit), `[videoId].ts` (PUT manual credit, authoring rate limit). All admin and Super Admin only; writes are origin-checked by `withAuth`.
- Every edit and every lookup that changes a credit is written to `adminAuditLog` (entity type `video_credit`); the Audit log page can filter it.
- `lib/app-database-role.js`: `videoCredits` added (read/write); `docs/audits/atlas/*.json` regenerated.

**Frontend**
- `components/course/VideoCredit.tsx` (new): the attribution box, a context provider, and the admin editor (name, channel link, original video link, "Look up on YouTube"). Students and instructors never see the editor or the status line.
- `components/course/LessonBlocks.tsx`: the box under every YouTube video, above its caption and the lesson text. Uploaded files, Vimeo and direct links get no box.
- Lesson page (editing for admin and Super Admin only), saved lessons (credits are saved with the offline copy), builder and builder preview (read-only).
- `pages/admin/video-credits.tsx` (new): totals, every YouTube embed with its course, lesson, title, creator, source and status, a status filter, inline editing, "Look up missing on YouTube", and the non-YouTube videos listed separately. Linked from the admin portal tabs and the phone navigation.
- `scripts/video-credits.js` (new): owner-run audit. Read-only by default; `--lookup` asks YouTube without storing; `--lookup --apply` stores; `--csv <file>` exports the inventory.

## 5. Inventory

### Live site (read-only, through the demo accounts' own access)

The demo student and instructor can open 11 of the 36 catalogue lessons. Those 11 lessons embed **6 YouTube videos**. YouTube's oEmbed endpoint identified **all 6**:

| Course | Lesson | Video title (YouTube) | YouTube URL | Creator | Channel URL | Source | Status |
|---|---|---|---|---|---|---|---|
| Forex Trading Fundamentals | Lesson 1: What Is Forex Trading? A Beginner's Introduction | What Is Forex? SIMPLIFIED | https://youtu.be/NhFlqFVBmxc | Arsalan Jan | https://www.youtube.com/@ArsalanJan | YouTube metadata | Verified |
| Algorithmic Trading & Automation | Introduction to Algorithmic Trading (The Code of the Market) | 15 Most Popular Algo Trading Strategies | https://youtu.be/ewSp6MjZ3aQ | QuantInsti Quantitative Learning | https://www.youtube.com/@quantinsti | YouTube metadata | Verified |
| Algorithmic Trading & Automation | Forex Bots and Scripts (The Tools of Automation) | How to Create Forex Trading Robot for FREE (no programming) | https://youtu.be/GE-t0oyGvrU | Petko Aleksandrov | https://www.youtube.com/@PetkoAleksandrov | YouTube metadata | Verified |
| Algorithmic Trading & Automation | Backtesting Strategies: The Time Machine | Forex Strategy Testing (easy backtesting for beginners) | https://youtu.be/PJXaNf9bn_Q | The Trading Channel (The Trading Channel) | https://www.youtube.com/@thetradingchannel | YouTube metadata | Verified |
| Algorithmic Trading & Automation | Optimizing Trading Algorithms (Fine-Tuning the Engine) | How to make your trading robot EA optimization 100X faster with MQL5 Cloud Computing | https://youtu.be/dRnPfpwOqAk | The Nomad Trader | https://www.youtube.com/@TheNomadTrader | YouTube metadata | Verified |
| Algorithmic Trading & Automation | Advanced Risk Management (The Fortified Defense) | Risk Management Is What Makes Successful Traders \| Jack Schwager Market Wizards #trading #forex | https://youtube.com/shorts/Mjs4NaZcnhA | Words of Rizdom | https://www.youtube.com/@wordsofrizdom | YouTube metadata | Verified |

Totals for what could be reached: 6 discovered, 6 identified automatically, 0 needing manual attribution, 0 unavailable. **25 lessons were not readable** by the demo accounts (paid lessons of courses they are not enrolled in); they are not counted above. Nothing has been stored in production.

### Not reachable from here

- **Production database:** no production connection on this machine, and the local `.env` user is not allowed to read lessons in the shared dev database (`not authorized … find on Forex_elearning_dev.lessons`). The complete production inventory comes from `/admin/video-credits` after deploy, or from `scripts/video-credits.js`.
- **Seed data:** `scripts/seed-dev.js` and `seed/seed.js` use one placeholder video 70 times (`dQw4w9WgXcQ`, Rick Astley, "Never Gonna Give You Up"). If any production lesson still holds it, oEmbed will credit Rick Astley correctly, but the lesson has the wrong video. Check the inventory for it.

## 6. Tests

- `tests/video-credit.test.js` (new, 16 tests, added to `npm test`): link parsing (every YouTube form, look-alike hosts refused), channel-link validation, placeholder and re-checked display values, oEmbed with a fake fetch (official endpoint, `redirect: 'error'`, 400/401/403/404 → unavailable, 429/network/missing author → error, non-channel `author_url` dropped), merge rules (manual and existing data never replaced), lookups with audit, manual-credit validation, saves and clearing, lesson credits (YouTube video blocks only, once each, placeholders when the database read fails), the inventory (builder, legacy, uploaded, Vimeo and unreadable links), and wiring (box placement, safe external links, staff-only editing, role and audit registration).
- Full suite: **1678 / 1678 pass**. `tsc --noEmit` clean. ESLint: 0 errors.
- End to end on a throwaway local database (mongod 9.0 on port 27118, app in dev mode on port 3100; never the shared dev or production database), **25 / 25 checks pass**:
  - before lookup, a student sees the box with the neutral placeholder and a working "View original video" link, with no edit controls; the API refuses a student (403 for the inventory and for saving)
  - the admin page lists 6 videos; "Look up on YouTube" identified 3 of 4 missing (real oEmbed calls) and marked the made-up id unavailable
  - credits from each source on the lesson page: oEmbed (Arsalan Jan, linked to the verified channel), legacy `videoUrl` lesson (QuantInsti), manual credit kept over YouTube metadata (Petko Aleksandrov; an invalid stored channel link is not linked), existing-data credit kept (The Trading Channel), a Shorts link (Words of Rizdom), a placeholder for the unavailable video, and no box for Vimeo
  - the box sits directly under the video; there are no page errors for students or staff
  - lesson completion and next-lesson navigation still work
  - inline admin editing: an invalid channel link is refused with a clear message; a valid one shows at once with its link; a name without a channel shows unlinked; the edits are in the audit log
  - mobile (390 px): no horizontal overflow; dark theme checked

## 7. Owner actions before deploy

1. **Atlas role:** add `videoCredits` to `forexorbitAppRole` (`docs/audits/atlas/forexorbitAppRole.atlas-admin-api.json`, regenerated). Without it, lessons still open and show the placeholder, but credits cannot be saved or looked up.
2. After deploy: open **Admin → Video credits** and choose "Look up missing on YouTube" (or run `scripts/video-credits.js --lookup`, then `--lookup --apply`).
3. Review anything left at "Needs review" or "Unavailable", and check the inventory for the Rick Astley placeholder.

## 8. Outstanding

- Vimeo videos get no credit box (the brief covers YouTube; Vimeo also has an official oEmbed endpoint if wanted later).
- New YouTube videos added later show the placeholder until an admin runs the lookup (no automatic lookup on lesson save).
- "The Trading Channel (The Trading Channel)" is exactly what YouTube returns; it can be tidied by hand on the admin page.
- The Jack Schwager short is published by "Words of Rizdom", so that channel is credited. Naming the original interview as well would be an editorial choice, made by hand.
