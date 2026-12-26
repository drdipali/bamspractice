import { test, expect, Page } from '@playwright/test';

const TEST_STUDENT_PHONE = '9999990001';
const TEST_STUDENT_EMAIL = 'e2e.student.9999990001@bams.com';
const TEST_STUDENT_PASS = 'student123';

const EDITOR_USERNAME = 'editor';
const EDITOR_PASSCODE = 'editor123';

const SUPER_ADMIN_EMAIL = 'admin@bams.com';
const SUPER_ADMIN_PASS = 'iamthebest@999';

async function loginAsTestStudent(page: Page) {
  await page.goto('/');

  // If already logged in from previous state in context, wait for builder
  const mobileInput = page.getByPlaceholder('10-digit mobile number');
  await expect(mobileInput).toBeVisible({ timeout: 20_000 });

  await mobileInput.fill(TEST_STUDENT_PHONE);
  await page.getByPlaceholder('Enter password').fill(TEST_STUDENT_PASS);
  await page.getByText('Log In with Mobile').click();

  // Check if builder loads or if account doesn't exist yet -> Sign Up
  const chooseChapters = page.getByText('Choose chapters');
  const noAccountErr = page.getByText(/No account found/i);

  const outcome = await Promise.race([
    chooseChapters.waitFor({ state: 'visible', timeout: 10_000 }).then(() => 'logged_in'),
    noAccountErr.waitFor({ state: 'visible', timeout: 10_000 }).then(() => 'need_signup'),
  ]);

  if (outcome === 'need_signup') {
    await page.getByText('Sign Up', { exact: true }).click();
    await page.getByPlaceholder('10-digit mobile number').fill(TEST_STUDENT_PHONE);
    await page.getByPlaceholder('e.g. student@bams.com').fill(TEST_STUDENT_EMAIL);
    await page.getByPlaceholder('Enter password').fill(TEST_STUDENT_PASS);
    await page.getByText('Create Student Account', { exact: true }).click();
  }

  await expect(chooseChapters).toBeVisible({ timeout: 20_000 });
}

async function loginStaffToAdminConsole(page: Page, identifier: string, password: string) {
  await page.goto('/');
  await page.getByText('Email / Staff', { exact: true }).click();
  await page.getByPlaceholder('e.g. admin@bams.com or staff username').fill(identifier);
  await page.getByPlaceholder('Enter password').fill(password);
  await page.getByText('Log In with Email', { exact: true }).click();
  await expect(page.getByText('BAMS Cloud Admin Console')).toBeVisible({ timeout: 20_000 });
}

test.describe('BAMS Practice Builder E2E Suite', () => {
  let capturedWeb3FormsAlerts: any[] = [];

  test.beforeEach(async ({ page }) => {
    capturedWeb3FormsAlerts = [];
    await page.route('https://api.web3forms.com/submit', async (route) => {
      try {
        const body = JSON.parse(route.request().postData() || '{}');
        capturedWeb3FormsAlerts.push(body);
      } catch {
        // Ignore unparseable bodies in mock
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
    });
  });

  test('Test 1 — Student Login & Mobile Layout', async ({ page }) => {
    // Verify at mobile viewport dimensions (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAsTestStudent(page);

    // Wait for chapter syllabus to render including full BAMS & Samhita taxonomy
    await expect(page.getByText('Charaka Samhita')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Loaded: [1-9][\d,]* Qs/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Rachana Sharir (Anatomy)')).toBeVisible();
    await expect(page.getByText('Bhaishajya Ratnavali')).toBeVisible();
    await expect(page.getByText('Yogaratnakara')).toBeVisible();

    // Verify Refresh Data & Rephrase buttons are not shown to students
    await expect(page.getByText(/Refresh Data/i)).toHaveCount(0);
    await expect(page.getByText(/Rephrase/i)).toHaveCount(0);

    // Verify Both language toggle button is never clipped at the right edge
    const bothBtn = page.getByText('Both', { exact: true }).first();
    await expect(bothBtn).toBeVisible();
    const bothBox = await bothBtn.boundingBox();
    expect(bothBox).not.toBeNull();
    expect(bothBox!.x + bothBox!.width).toBeLessThanOrEqual(391);

    // Assert zero horizontal overflow on mobile viewport
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Assert "Uncategorized" and legacy Google Sheet sync notices never appear to students
    await expect(page.getByText(/uncategorized/i)).toHaveCount(0);
    await expect(page.getByText(/needs review/i)).toHaveCount(0);
    await expect(page.getByText(/Cloud Question Sync Notice/i)).toHaveCount(0);
    await expect(page.getByText(/Anyone with the link can view/i)).toHaveCount(0);
  });

  test('Test 2 — Chapter Practice & Generate Test (Bilingual)', async ({ page }) => {
    await loginAsTestStudent(page);

    // Wait for verified chapters in Charaka Samhita > Sutrasthana to load
    const verifiedChapterRows = page.locator('text=/^Chapter \\d+$/').locator('..');
    await expect(verifiedChapterRows.first()).toBeVisible({ timeout: 15_000 });

    // Select 3 verified chapters (Chapters 1, 4, and 5 exist in bundled Charaka Sutrasthana)
    for (const chLabel of ['Chapter 1', 'Chapter 4', 'Chapter 5']) {
      const chEl = page.getByText(chLabel, { exact: true }).first();
      await chEl.scrollIntoViewIfNeeded();
      await chEl.click();
    }

    // On mobile (< 820px), switch to Basket & Config tab; on desktop, basket is already visible
    const basketTab = page.getByText(/Basket & Config/i);
    if (await basketTab.isVisible()) {
      await basketTab.click();
    }

    // Click Generate practice test button
    const generateBtn = page.getByText(/Generate practice test/i).first();
    await expect(generateBtn).toBeVisible({ timeout: 10_000 });
    await generateBtn.click();

    // Wait for Question 1 to render
    await expect(page.getByText(/Question 1 of \d+/)).toBeVisible({ timeout: 25_000 });

    // Verify bilingual text (English + Devanagari) is visible
    const bodyText = await page.locator('body').innerText();
    expect(/[A-Za-z]{3,}/.test(bodyText)).toBe(true);
    expect(/[\u0900-\u097F]{2,}/.test(bodyText)).toBe(true);
  });

  test('Test 3 — Full Mock Test (120 Questions)', async ({ page }) => {
    await loginAsTestStudent(page);

    // Switch to Mixed & Mock Tests tab
    await page.getByText('Mixed & Mock Tests').click();
    await expect(page.getByText('Full-Syllabus AIAPGET Mock Test')).toBeVisible({ timeout: 10_000 });

    // Start AIAPGET Full Mock Test
    await page.getByText('Start Full Mock Test').click();

    // Assert question count is 120 (not 14 fallback)
    await expect(page.getByText('Question 1 of 120')).toBeVisible({ timeout: 30_000 });
  });

  test('Test 4 — Bookmarks & My Growth', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await loginAsTestStudent(page);

    // Select Chapter 1 and start a quick practice quiz
    const ch1 = page.getByText('Chapter 1', { exact: true }).first();
    await expect(ch1).toBeVisible({ timeout: 15_000 });
    await ch1.click();

    const basketTab = page.getByText(/Basket & Config/i);
    if (await basketTab.isVisible()) {
      await basketTab.click();
    }

    await page.getByText(/Generate practice test/i).first().click();
    await expect(page.getByText(/Question 1 of \d+/)).toBeVisible({ timeout: 25_000 });

    // Bookmark Question 1
    const bookmarkBtn = page.getByText('Bookmark 🔖');
    await expect(bookmarkBtn).toBeVisible();
    await bookmarkBtn.click();
    await expect(page.getByText('Bookmarked 🔖')).toBeVisible();

    // Answer Question 1 and finish quiz to generate a My Growth log
    const optionA = page.getByText('A', { exact: true }).first();
    await optionA.click();
    const submitAnsBtn = page.getByText('Submit Answer');
    if (await submitAnsBtn.isVisible()) {
      await submitAnsBtn.click();
    }

    await page.getByText('Finish & see results').click();
    const confirmEarlyBtn = page.getByText('Yes, Submit Exam');
    if (await confirmEarlyBtn.isVisible()) {
      await confirmEarlyBtn.click();
    }

    // Verify Results screen renders
    await expect(page.getByText('Performance Summary')).toBeVisible({ timeout: 15_000 });

    // Navigate back to builder and verify dedicated Bookmarks tab shows the saved question
    await page.getByText('Back to builder').click();
    const bookmarksTab = page.getByText('🔖 Bookmarks');
    await expect(bookmarksTab).toBeVisible({ timeout: 10_000 });
    await bookmarksTab.click();

    await expect(page.getByText('My Bookmarks & Revision').first()).toBeVisible();
    await expect(page.getByText('1 MCQ in 1 Chapter')).toBeVisible();

    // Open My Growth tab and verify charts render without console errors
    await page.getByText('📈 My Growth').click();
    await expect(page.getByText('Progress & Score Trajectory')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Classical Samhita Mastery')).toBeVisible();
    await expect(page.getByText('Recent Practice Sessions')).toBeVisible();

    // Wait for Recharts SVG charts to render inside ResponsiveContainer
    const chartSvgs = page.locator('.recharts-surface');
    await expect(chartSvgs.first()).toBeVisible({ timeout: 15_000 });
    expect(await chartSvgs.count()).toBeGreaterThanOrEqual(2);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Test 5 — Admin Role & UPI Guardrail', async ({ page }) => {
    // Before any approved reviews exist, Login Page must hide Testimonials section (no fake quotes)
    await page.goto('/');
    await expect(page.getByText('BAMS Practice Builder')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('What BAMS Students Say')).toHaveCount(0);

    // Part A: Log in as Question Editor and verify restricted UI
    await loginStaffToAdminConsole(page, EDITOR_USERNAME, EDITOR_PASSCODE);

    // Wait for Question Management CMS list to finish loading
    await expect(page.getByText(/Cloud Question Bank/i)).toBeVisible({ timeout: 20_000 });

    // Verify Row A toolbar buttons and Row B filter pills wrap & stay strictly inside viewport & container
    const viewport = page.viewportSize()!;
    const qmContainerBox = await page.locator('[aria-label="Auto-Fix Chapter Tags from Citations"]').locator('..').locator('..').boundingBox();
    const rowATexts = [
      '+ Add New Question',
      'Upload Excel / CSV',
      'Import from Google Sheet',
      'Google Drive Sync',
      'Auto-Fix Chapter Tags',
    ];
    const rowAYs = new Set<number>();
    for (const label of rowATexts) {
      const btn = page.getByText(label, { exact: true }).first();
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      if (qmContainerBox) {
        expect(box!.x + box!.width).toBeLessThanOrEqual(qmContainerBox.x + qmContainerBox.width + 1);
      }
      rowAYs.add(Math.round(box!.y / 10));
    }
    if (viewport.width <= 450) {
      expect(rowAYs.size).toBeGreaterThan(1);
    }

    const rowBPatterns = [
      /^All \(\d+\)$/,
      /^Standard \(\d+\)$/,
      /^Assertion \/ Reason \(\d+\)$/,
      /^Match Pair \(\d+\)$/,
      /^Statement \(\d+\)$/,
    ];
    const rowBYs = new Set<number>();
    for (const pattern of rowBPatterns) {
      const pill = page.getByText(pattern).first();
      await expect(pill).toBeVisible();
      const box = await pill.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      rowBYs.add(Math.round(box!.y / 10));
    }
    if (viewport.width <= 450) {
      expect(rowBYs.size).toBeGreaterThan(1);
    }
    // Verify wrapped filter pills are directly clickable without scrolling
    await page.getByText(/^Match Pair \(\d+\)$/).first().click();
    await page.getByText(/^All \(\d+\)$/).first().click();

    // Verify Bulk Upload modal supports full BAMS Subject taxonomy & custom topic mapping
    await page.getByText('Upload Excel / CSV', { exact: true }).click();
    await expect(page.getByText(/1\. Target Classical Samhita, Sthana & Chapter/i)).toBeVisible();
    await page.getByLabel('Samhita or Subject', { exact: true }).selectOption('Rachana Sharir (Anatomy)');
    await page.getByLabel('Sthana or Section', { exact: true }).selectOption('Topic-Wise');
    await page.getByLabel('Chapter', { exact: true }).selectOption('__CUSTOM_TOPIC__');
    await page.getByPlaceholder(/Osteology \/ Asthi Sharir/i).fill('Osteology / Asthi Sharir');
    await expect(
      page.getByText('Rachana Sharir (Anatomy) › Topic-Wise › Osteology / Asthi Sharir')
    ).toBeVisible();
    await page.getByText('Cancel', { exact: true }).click();

    const adminOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(adminOverflow).toBe(false);

    // Assert restricted tabs/buttons are hidden for Question Editor
    await expect(page.getByText(/User Directory/i)).toHaveCount(0);
    await expect(page.getByText(/Feedback & Reviews/i)).toHaveCount(0);
    await expect(page.getByText(/AI Settings/i)).toHaveCount(0);
    await expect(page.getByText(/Purge All Questions/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Delete/i })).toHaveCount(0);
    await expect(page.getByText(/^Delete$/i)).toHaveCount(0);

    // Also verify Question Editor can open Syllabus Folders and see Edit, but NEVER Delete
    await page.getByText(/Syllabus Folders/i).first().click();
    await expect(page.getByText('Charaka Samhita').first()).toBeVisible({ timeout: 10_000 });
    await page.getByText('Charaka Samhita').first().click();
    await page.getByText('Sutrasthana').first().click();
    await page.getByText('Chapter 1', { exact: true }).first().click();
    await expect(page.getByLabel('Edit Folder Question #1', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel(/Delete Folder Question/i)).toHaveCount(0);
    await expect(page.getByText(/^Delete$/)).toHaveCount(0);

    // Selecting a question as Question Editor must still never show Bulk Delete
    await page.getByText(/☐ Select All/i).click();
    await expect(page.getByLabel('Delete Selected Folder Questions')).toHaveCount(0);
    await page.getByText(/☑ Deselect All/i).click();

    // Return to Builder and Log Out
    await page.getByText('Back to App').click();
    await page.getByLabel('Log Out').click();

    // Part B: Log in as Super Admin and verify Pending Badge, Top Alert Banner, Sorting & UPI Guardrail
    await loginStaffToAdminConsole(page, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASS);

    // Assert red notification badge & top pending banner are immediately visible on login
    await expect(page.getByText(/🔴 \d+ Pending/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/🔔 Pending Access Requests \(\d+\)/)).toBeVisible();

    // Open User Directory & Activity tab and switch to All Users to verify pending sorting
    await page.getByText(/User Directory & Activity/i).click();
    await expect(page.getByText('All Registered Users')).toBeVisible({ timeout: 15_000 });

    // Pending student Priya Patel must be sorted to the very top of User Directory
    const firstPendingBadge = page.getByText('🔴 Pending Approval').first();
    await expect(firstPendingBadge).toBeVisible();
    await expect(page.getByText(/Priya Patel \(priya\.bams@bams\.com\)/).first()).toBeVisible();
    await expect(page.getByText(/Paid via GPay UPI Ref 9830021445/).first()).toBeVisible();
    await expect(page.getByText(/Requested:/).first()).toBeVisible();

    // Click Grant / Extend on a student account
    const grantBtn = page.getByText('✓ Grant / Extend').first();
    await expect(grantBtn).toBeVisible();
    await grantBtn.click();

    // Verify Approval Modal opens and Confirm stays disabled while UPI ID is empty
    await expect(page.getByText('Approve Subscription Access')).toBeVisible();
    const upiInput = page.getByPlaceholder('Enter verified UPI ID or UTR number');
    await expect(upiInput).toHaveValue('');

    const confirmBtn = page.getByRole('button', { name: /Confirm & Activate/i });
    await expect(confirmBtn).toBeDisabled();

    // Enter a UPI ID and verify Confirm becomes enabled
    await upiInput.fill('UPI-E2E-TEST-998877');
    await expect(confirmBtn).toBeEnabled();
    await page.getByLabel('Close Approval Modal').click();

    // Part B2: Syllabus Folders Tab -> Create Custom Topic -> Upload CSV -> Instant Live Student Sync
    await page.getByText(/Syllabus Folders/i).first().click();
    await expect(page.getByText('GK (General Knowledge)')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Rachana Sharir (Anatomy)')).toBeVisible({ timeout: 10_000 });
    await page.getByText('Rachana Sharir (Anatomy)').first().click();

    await page.getByText('+ Add New Topic', { exact: true }).click();
    await page.getByPlaceholder(/Osteology \/ Asthi Sharir/i).fill('Osteology / Asthi Sharir');
    await page.getByText('Create Folder', { exact: true }).click();
    await expect(page.getByText('Osteology / Asthi Sharir', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await page.getByText('Osteology / Asthi Sharir', { exact: true }).first().click();

    await expect(page.getByText(/Mapping:/i)).toBeVisible();
    await page.getByText('Upload Excel / CSV Here', { exact: true }).click();
    await expect(
      page.getByText('Rachana Sharir (Anatomy) > Osteology / Asthi Sharir').last()
    ).toBeVisible();

    const csvPayload = [
      'Question Text,Option A,Option B,Option C,Option D,Correct Answer',
      'According to Acharya Sushruta what is the total number of Asthi?,300,360,206,108,A',
    ].join('\n');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'osteology.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvPayload, 'utf-8'),
    });
    await expect(page.getByText(/Confirm & Upload \(1\)/i)).toBeEnabled({ timeout: 10_000 });
    await page.getByText(/Confirm & Upload \(1\)/i).click();

    await expect(
      page.getByText(/According to Acharya Sushruta what is the total number of Asthi/i)
    ).toBeVisible({ timeout: 10_000 });

    // Add a second question directly via "Add Question" button inside folder
    await page.getByLabel('Add Question to Current Folder').click();
    await expect(page.getByText('Add New Question to Cloud DB')).toBeVisible();
    await expect(
      page.getByText('Rachana Sharir (Anatomy) > Osteology / Asthi Sharir').last()
    ).toBeVisible();
    await expect(page.getByText('✓ Marked as Chapter-Verified')).toBeVisible();
    await page
      .getByPlaceholder('Enter question text in English and Hindi/Sanskrit...')
      .fill('How many Tarunasthi types exist? / तरुणास्थि के कितने प्रकार हैं?');
    await page.getByPlaceholder('Option A text...').fill('One / एक');
    await page.getByPlaceholder('Option B text...').fill('Five / पांच');
    await page
      .getByPlaceholder('Detailed explanation, commentary (e.g. Chakrapanidatta), or mnemonic...')
      .fill('Sushruta Sharira 5/20');
    await page.getByText('Save & Publish to Cloud DB', { exact: true }).click();
    await expect(page.getByText(/Osteology \/ Asthi Sharir \(2 Qs\)/i)).toBeVisible({
      timeout: 10_000,
    });

    // Click Edit on Question #1 and confirm e.stopPropagation() kept checkbox unselected
    await page.getByLabel('Edit Folder Question #1', { exact: true }).click();
    await expect(page.getByText(/Edit Question #1/i)).toBeVisible();
    await expect(page.getByText('Move to Another Folder (All)')).toBeVisible();

    const stemField = page.getByPlaceholder('Enter question text in English and Hindi/Sanskrit...');
    const currentStem = await stemField.inputValue();
    await stemField.fill(`${currentStem} [Edited In Folder]`);
    await page.getByText('Save Changes', { exact: true }).click();

    // Folder stays open and edited stem updates immediately
    await expect(page.getByText(/\[Edited In Folder\]/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Osteology \/ Asthi Sharir \(2 Qs\)/i)).toBeVisible();

    // Delete Question #1 as Super Admin and confirm count drops back to 1 Qs
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByLabel('Delete Folder Question #1', { exact: true }).click();
    await expect(page.getByText(/Osteology \/ Asthi Sharir \(1 Qs\)/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText(/\[Edited In Folder\]/)).toHaveCount(0);

    // Add a temporary question to test Bulk Select + Delete Selected (N)
    await page.getByLabel('Add Question to Current Folder').click();
    await page
      .getByPlaceholder('Enter question text in English and Hindi/Sanskrit...')
      .fill('Temporary Bulk Delete Probe Question');
    await page.getByPlaceholder('Option A text...').fill('Alpha');
    await page.getByPlaceholder('Option B text...').fill('Beta');
    await page.getByText('Save & Publish to Cloud DB', { exact: true }).click();
    await expect(page.getByText(/Osteology \/ Asthi Sharir \(2 Qs\)/i)).toBeVisible({
      timeout: 10_000,
    });

    // Click card #1 (Temporary question) to select just 1 item -> Delete Selected (1)
    await page.getByText('Temporary Bulk Delete Probe Question').click();
    await expect(page.getByText('Delete Selected (1)', { exact: true })).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByLabel('Delete Selected Folder Questions').click();
    await expect(page.getByText(/Osteology \/ Asthi Sharir \(1 Qs\)/i)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText('Temporary Bulk Delete Probe Question')).toHaveCount(0);

    // Sticky Folder Search: filter inside folder (#1 / Clear) and toggle Search all subjects (#193)
    const folderSearchInput = page.getByLabel('Search Folder Questions Input');
    await expect(folderSearchInput).toBeVisible();
    await folderSearchInput.fill('#1');
    await page.getByLabel('Search Folder Questions', { exact: true }).click();
    await expect(page.getByText('Showing 1 match out of 1 Qs')).toBeVisible();
    await page.getByLabel('Search all subjects').click();
    await folderSearchInput.fill('#193');
    await page.getByLabel('Search Folder Questions', { exact: true }).click();
    await expect(page.getByText(/Showing \d+ match(?:es)? out of \d[\d,]* Qs/)).toBeVisible();
    await expect(page.getByLabel('Edit Folder Question #193', { exact: true })).toBeVisible();
    await page.getByLabel('Clear Folder Search').click();
    await page.getByLabel('Search inside this folder').click();

    const folderOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(folderOverflow).toBe(false);

    // Seed fake stale localStorage cache keys to confirm Back to App / Refresh Data invalidates them
    await page.evaluate(() => {
      window.localStorage.setItem('verified_counts', '{"stale":true}');
      window.localStorage.setItem('available_syllabus_data', '{"stale":true}');
    });

    // Return to Student Portal and confirm live sync notice + dynamic parent/child live counts
    await page.getByText('Back to App').click();
    await expect(
      page.getByText('✓ Live Sync Complete: Successfully updated latest questions!')
    ).toBeVisible({ timeout: 10_000 });
    const staleKeysRemaining = await page.evaluate(() => ({
      verified: window.localStorage.getItem('verified_counts'),
      syllabus: window.localStorage.getItem('available_syllabus_data'),
    }));
    expect(staleKeysRemaining.verified).toBeNull();
    expect(staleKeysRemaining.syllabus).toBeNull();

    await page.getByPlaceholder('Search, e.g. charaka sutra 1').fill('Osteology');
    await expect(page.getByText('Rachana Sharir (Anatomy)').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Osteology / Asthi Sharir').first()).toBeVisible();
    await expect(page.getByText('1 Qs', { exact: true }).first()).toBeVisible();
    await page.getByPlaceholder('Search, e.g. charaka sutra 1').fill('');
    await expect(page.getByText(/Refresh Data/i)).toHaveCount(0);

    const chapterOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(chapterOverflow).toBe(false);

    // Part B3: Submit Student Feedback -> Approve in Super Admin -> Verify on Login Page
    await page.getByLabel('Give Feedback').first().click();
    await expect(page.getByText('Share Your Feedback')).toBeVisible();
    await page.getByLabel('Rate 5 stars').click();
    await page.getByPlaceholder('Enter your name').fill('Dr. Ananya Deshmukh');
    await page.getByPlaceholder('e.g., Final Year BAMS, Pune').fill('Final Year BAMS, Pune');
    await page
      .getByPlaceholder('How is Vedabhyas helping your AIAPGET prep?')
      .fill('Vedabhyas question bank boosted my confidence!');
    await page.getByLabel('Submit Feedback').click();
    await expect(page.getByText('Thank you for your feedback!')).toBeVisible({ timeout: 10_000 });

    // Open Admin Panel -> Feedback & Reviews -> Approve testimonial for Login Page
    await page.getByLabel('Open Admin Dashboard').click();
    await expect(page.getByText(/Feedback & Reviews/i)).toBeVisible({ timeout: 10_000 });
    await page.getByText(/Feedback & Reviews/i).click();
    await expect(
      page.getByText(/Vedabhyas question bank boosted my confidence!/i)
    ).toBeVisible({ timeout: 10_000 });
    await page.getByLabel('Show on Login Page for Dr. Ananya Deshmukh').click();
    await expect(
      page.getByText('Approved: Testimonial is now visible on the Login Page.')
    ).toBeVisible({ timeout: 10_000 });

    // Log out to Login Screen and verify approved testimonial appears with zero horizontal overflow
    await page.getByText('Back to App').click();
    await page.getByLabel('Log Out').click();
    await expect(page.getByText('What BAMS Students Say')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Dr. Ananya Deshmukh')).toBeVisible();
    await expect(page.getByText('Final Year BAMS, Pune')).toBeVisible();
    await expect(page.getByText(/Vedabhyas question bank boosted my confidence!/i)).toBeVisible();

    const loginTestimonialsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(loginTestimonialsOverflow).toBe(false);

    // Part C: Locked Student Request Access + Web3Forms Email Alert verification

    await page.getByText('Email / Staff', { exact: true }).click();
    await page.getByPlaceholder('e.g. admin@bams.com or staff username').fill('sharma.ayur@bams.com');
    await page.getByPlaceholder('Enter password').fill('student123');
    await page.getByText('Log In with Email', { exact: true }).click();

    await expect(page.getByText('Account Locked / Subscription Required')).toBeVisible({ timeout: 15_000 });
    await page.getByPlaceholder(/UPI Ref \/ GPay Transaction ID/i).fill('UTR-E2E-112233');
    await page.getByText(/Request Access from Admin/i).click();

    await expect(page.getByText('Request sent to Admin!').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Request Sent! Waiting for Admin Approval')).toBeVisible();

    const accessAlert = capturedWeb3FormsAlerts.find(
      (a) => a.subject === '[BAMS Practice] Access / Subscription Request'
    );
    expect(accessAlert).toBeTruthy();
    expect(accessAlert.access_key).toBe('5dc3e221-52c9-4f93-b9d8-ff5cf744f9f2');
    expect(accessAlert.from_name).toBe('BAMS Practice Alerts');
    expect(accessAlert.message).toContain('sharma.ayur@bams.com');
    expect(accessAlert.message).toContain('UTR-E2E-112233');
    expect(accessAlert.message).toContain('IST');

    const studentLoginAlert = capturedWeb3FormsAlerts.find(
      (a) => a.subject === '[BAMS Practice] New Student Login' && String(a.message).includes('sharma.ayur@bams.com')
    );
    expect(studentLoginAlert).toBeTruthy();

    // Verify Admin/Editor logins earlier in this test never triggered alerts
    const staffAlerts = capturedWeb3FormsAlerts.filter((a) => {
      const msg = String(a.message || '').toLowerCase();
      return msg.includes('admin@bams.com') || msg.includes('editor@bams.editor');
    });
    expect(staffAlerts.length).toBe(0);
  });
});
