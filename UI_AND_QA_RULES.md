# UI & QA Guardrail Rules (Mandatory for All Future Edits)

Every code change, feature addition, or bugfix in this repository **must** satisfy all rules below before being committed or pushed to `main`.

---

## 1. Zero Horizontal Overflow
- Every button bar, filter pill row, header, modal action row, and tab bar **MUST** use either `flexWrap: 'wrap'` (web: `flex-wrap: wrap`) or a horizontal scroll container (`<ScrollView horizontal showsHorizontalScrollIndicator={false}>` / `overflow-x: auto`) so nothing ever clips off-screen on Desktop (`1280px`) or Mobile (`390×844`).
- Flex text containers and cards inside rows **MUST** include `minWidth: 0` / `flexShrink: 1` and `maxWidth: '100%'` so long labels, Sanskrit shlokas, citations, or subject names wrap cleanly inside the viewport.
- No view should ever cause `document.documentElement.scrollWidth > window.innerWidth` on Desktop (`1280px`) or Mobile (`390×844`).

## 2. No Silent Failures
- Every async action button (e.g., **Generate practice test**, **Start Full Mock Test**, **Save**, **Approve / Grant**, **Sync**, **Bulk Delete / Verify**) **MUST**:
  1. Disable repeat presses and display an inline loading state / `<ActivityIndicator />` while awaiting async work.
  2. Wrap the async operation in `try / catch / finally` and surface a clear, visible error banner or toast if Supabase or the Cloud DB request fails — never fail silently or fall back to stale demo arrays without informing the user.

## 3. Single Source of Truth
- Never read or filter from an empty in-memory array when authoritative data lives in Supabase / Cloud DB (always fetch on demand from Cloud DB / indexed chapter queries and use chapter metadata counts for status checks).
- Never expose `Uncategorized` or `Needs Review` questions or chapters in the Student Portal (`ChapterTree`, search results, chapter-count RPCs, or practice/mock generators).
- Guard `Mark Verified` (both single and bulk) against verifying any uncategorized question.

## 4. Consistent Math
- Accuracy % **MUST** always use one unified formula everywhere:
  $$\text{Accuracy \%} = \text{round}\left(\frac{\text{correct\_count}}{\text{correct\_count} + \text{wrong\_count}} \times 100\right)$$
  (ignoring skipped/unattempted questions, returning `0` when attempted is `0`).
- Apply this identical formula across `Scorecard`, `ChapterAccuracyList`, `SubjectWeakAreaAnalysis`, `MyGrowthDashboard` (KPI cards, Progress & Score Trajectory chart, Classical Samhita Mastery bar chart, Recent Practice Sessions), `AppContext`, and `backend.ts`.
- When a student finishes early, display `X/Y answered (Z total)` so session counts and accuracy badges stay 100% consistent with charts.

## 5. Automated Pre-Push Check
Before pushing any change to `main`:
1. Run `npx tsc --noEmit` to ensure zero TypeScript errors.
2. Run the production web bundle build (`npm run build:web` — the Expo Web equivalent of `npx vite build`, generating `dist/`).
3. Run `npm run test:e2e` (Playwright across **Desktop Chrome `1280×800`** and **Mobile Chrome `390×844`**) verifying:
   - Zero horizontal overflow (`scrollWidth <= innerWidth`)
   - Zero uncaught `pageerror` or `console.error` failures
   - All 5 core E2E suites pass (Student login & mobile layout, Bilingual Chapter Practice, 120-Q Full Mock Test, Bookmarks & My Growth charts, Question Editor role restrictions & Super Admin UPI guardrail).
