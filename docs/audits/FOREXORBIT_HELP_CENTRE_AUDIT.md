# Help Centre audit (`pages/help.tsx`)

Date: 16 December 2026. Base: origin/master `c288f08`. **Status: all fixes applied** (section "Done"), uncommitted.

Each claim on `/help` was checked against the code.

## Wrong or outdated (must fix)

| Help Centre says | The app actually does | Evidence |
|---|---|---|
| Click "Sign Up" on the homepage | The landing CTA is **Start free** / **Create a free account**; the header says Sign in | `pages/index.tsx` |
| Select your role: Student, **Instructor or Admin** | Only **Student or Instructor**; the role must be chosen before email or **Continue with Google** sign-up. Admin cannot sign up | `pages/signup.tsx`, `lib/account-approval` |
| "Complete the email verification if required" | Vague. After sign-up a **Check your email** screen appears. **Instructors** wait for approval ("Your registration is pending approval") | `pages/signup.tsx` |
| Onboarding: photo, experience level, topics, **notification preferences** | Required for **new students only**, 4 steps: **Personal details** (name, date of birth, contact number; photo optional) → **Trading experience** (level, years) → **Preferences** (at least one topic) → **Confirmation**. Notifications are set in Settings, not onboarding. Courses open after it is finished | `pages/onboarding.tsx`, `lib/student-profile.ts` |
| Dashboard: Enrolled courses, **Upcoming classes**, Progress overview, **Leaderboard** | Dashboard sections: **Up next**, **Due soon**, **My courses**, **Learning activity**, **Milestones**, upcoming quizzes and assignments, quiz performance, **Practice trading**, **Invite a friend**. The leaderboard is a separate page | `pages/dashboard.tsx` |
| Click "Enroll" | The button is **Enroll Now** (free). Paid lessons show **Unlock full course** (Paystack); after paying, **Check payment status** if the lesson is still locked | `pages/courses/[id].tsx`, `PaystackCourseUnlock.tsx` |
| Course page shows "instructor information" | Not verified on the public course page. Check before keeping this | — |
| "Watch videos… progress is automatically saved" | Completion is **only** the student's **Mark lesson complete** button. Videos remember the position only with functional-cookie consent | `LessonCompletion.tsx`, `lib/playback-position.ts` |
| **"Use the lesson chat"** | **There is no lesson chat** | `pages/courses/[id]/lessons/[lessonId].tsx` |
| "Access lesson summaries" | No summary feature found. Lessons have content blocks, **Open PDF / Download** files, **Take quiz**, assignments and practical tasks | `LessonBlocks.tsx`, `LessonActivities.tsx` |
| **Community Chat**: level-based rooms; images, videos and audio; emoji reactions; market updates | Community is now a **Q&A forum**: **Ask a question** (Title, Category, Details), replies, up/down votes, the asker (or a moderator) can **Accept answer**, edit or delete your own posts, search, and filters (Unanswered, Popular, My activity…) | `pages/community*.tsx`, `lib/community-qa-store.ts` |
| Consultations: select an expert → request → wait → **private chat session** | Pick an expert → **Book a time** from their published hours → **Request consultation** (not confirmed until the expert accepts) → **Join consultation** opens a **Google Meet or Zoom** link. You can cancel or **Request new time**. No payment | `pages/consultations/index.tsx`, `lib/consultation-booking.js` |
| "Advanced community rooms unlock as you progress" | No level-locked rooms exist now | — |
| "Ensure you're connected to the chat (connection indicator)" | Community has no live chat | — |
| Profile photo: 5MB, JPG/PNG/GIF | **Not yet verified** against the upload limits in `components/profile/PhotoField` / the upload API | — |
| "Some features require completing your profile first" | Precisely: new **students** must finish onboarding before courses open | `lib/onboarding-route.ts` |
| Account approval for "instructors/admins" | Instructor accounts wait for approval; admins do not sign up | — |

## Missing from the Help Centre (features that exist)

- **Payments:** one payment per course, Paystack, NGN plus the Paystack fee, the **Payments** page, refunds (link `/refunds`).
- **Practice desk** (`/student-dashboard`): **Open your practice account** (USD 10,000 virtual), **New simulated order** (Market / Limit / Stop, Buy / Sell, a stop-loss on every order, leverage 1:30, minimum 1,000 units), orders paused while the market is closed, stop-out at 50%, **Reset account**, Journal, Results, Planner, Guide, Practice leaderboard, and **trade reviews** from instructors.
- **Practical tasks and assignments:** open from the lesson; statuses (To do, Awaiting grading, Returned for revision, Graded).
- **Saved lessons / offline reading:** **Save for offline** on a lesson → **Saved lessons**; removed at sign-out.
- **AI Assistant** (if live).
- **Invite a friend:** invite link and points.
- **Account:** Forgot password, Continue with Google, Settings (Profile, Learning, Security, Appearance, notifications), **cookie settings**.
- **Install the app** (PWA).
- **Certificates are switched off**: do not mention them.

## Next steps (not done)

1. Rewrite `pages/help.tsx` from the tables above, in the trust-page design, with accurate button names.
2. Verify the remaining unverified items: photo upload limits, instructor info on the course page, and whether the AI Assistant is live.
3. Add a test that pins the key labels (Enroll Now, Mark lesson complete, Save for offline, Ask a question, Book a time) so the help copy fails a test if the UI changes.

## Done (16 December 2026)

- **`pages/help.tsx` rewritten** from the tables above in the site's current design. It has a topic index and nine sections: Getting started, Courses and payment, Lessons and progress, The practice desk, Community, Consultations and AI, Account and settings, For instructors, Troubleshooting. Every control is named in bold exactly as the app shows it.
- **Remaining items verified:**
  - **Photo:** up to 5 MB (`components/profile/prepare-photo.ts`); JPEG, PNG, GIF or WebP; HEIC refused (`lib/cloudinary.ts`); cropped square.
  - **Public course page:** shows no instructor information, so that claim was dropped.
  - **AI Assistant:** live (`/api/ai/check-config` → `configured: true`), so it is included.
  - **Practice-desk rules taken from `lib/trading`:** 1:30, minimum 1,000 units, 2% risk per trade and 5% in total, stop-out at a 50% margin level, reset once every 30 days.
  - **Sessions:** signed out after 30 minutes idle and after 12 hours at most.
- **`tests/help-centre.test.js` (new, in `npm test`):**
  - Every bold label (more than 60) must exist in the app's code.
  - The false claims must not return.
  - The stated rules (photo, session, trading limits, Meet/Zoom) are checked against the code.
- The `lib/referrals.js` comment is updated for cookie consent.
- Checks: `npm test` 1583/1584 (the known date test); `tsc`; `next build`; screenshots at 1280 px and 390 px with no sideways scroll.
