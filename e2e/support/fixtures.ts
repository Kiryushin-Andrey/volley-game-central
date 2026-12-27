import { expect, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { Pool } from 'pg';

export type DevUser = {
  id: number;
  displayName: string;
  phoneLocal: string;
  isAdmin: boolean;
  isTc: boolean;
};

export type GameFixture = {
  id: number;
  title: string;
  dateTime: Date;
};

type UiGameInput = {
  title: string;
  dateTime?: Date;
  maxPlayers?: number;
  unregisterDeadlineHours?: number;
  paymentAmount?: string;
  pricingMode?: 'per_participant' | 'total_cost';
  gameFormat?: 'recreational' | 'positions';
  /** @deprecated use gameFormat: 'positions' */
  withPositions?: boolean;
  readonly?: boolean;
  locationName?: string;
  locationLink?: string;
};

const pool = new Pool({
  host: process.env.POSTGRES_HOST || '127.0.0.1',
  port: Number(process.env.POSTGRES_PORT || 5432),
  user: process.env.POSTGRES_USER || 'postgres',
  password: process.env.POSTGRES_PASSWORD || 'postgres',
  database: process.env.POSTGRES_DB || 'volley_game_central',
});

export async function waitForBackend(request: APIRequestContext) {
  await expect
    .poll(
      async () => {
        try {
          const response = await request.get('/api/health', { timeout: 5_000 });
          return response.status();
        } catch {
          return 0;
        }
      },
      { timeout: 45_000, message: 'backend health endpoint should be reachable through Vite proxy' }
    )
    .toBe(200);
}

export function uniqueRunId(testInfo: TestInfo) {
  return `${testInfo.workerIndex}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function uniqueName(testInfo: TestInfo, label: string) {
  return `E2E ${label} ${uniqueRunId(testInfo)}`;
}

export function uniquePhoneLocal(testInfo: TestInfo, suffix: number) {
  const timestamp = Date.now().toString().slice(-8);
  return `6${timestamp}${testInfo.workerIndex}${suffix}`;
}

export async function openDevLogin(page: Page) {
  const welcomeHeading = page.getByRole('heading', { name: 'Welcome' });
  if (!(await welcomeHeading.isVisible().catch(() => false))) {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
  }
  await expect(welcomeHeading).toBeVisible();
  await page.getByRole('button', { name: 'Phone number' }).click();
  await expect(page.getByText('Dev mode: No SMS verification required')).toBeVisible();
}

export async function devLogin(page: Page, testInfo: TestInfo, label: string, isAdmin = false, isTc = false): Promise<DevUser> {
  const displayName = uniqueName(testInfo, label);
  const phoneLocal = uniquePhoneLocal(testInfo, isAdmin ? 8 : isTc ? 7 : 1);

  return devLoginAs(page, { id: 0, displayName, phoneLocal, isAdmin, isTc });
}

export async function devLoginAs(page: Page, user: DevUser): Promise<DevUser> {
  await openDevLogin(page);
  await page.getByLabel('Phone number').fill(user.phoneLocal);
  await page.getByLabel('Display name').fill(user.displayName);

  if (user.isAdmin) {
    await page.getByLabel('Administrator').check();
  }
  if (user.isTc) {
    await page.getByLabel('Technical Committee').check();
  }

  await page.getByRole('button', { name: 'Dev Login' }).click();
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  await expect(page.getByLabel('Edit display name')).toContainText(user.displayName);

  const currentUser = await page.evaluate(async () => {
    const response = await fetch('/api/users/me', { credentials: 'include' });
    if (!response.ok) throw new Error(`Failed to load current user: ${response.status}`);
    return response.json();
  });

  return {
    id: currentUser.user.id,
    displayName: user.displayName,
    phoneLocal: user.phoneLocal,
    isAdmin: user.isAdmin,
    isTc: user.isTc,
  };
}

export async function assignPlayerLevelViaApi(
  request: APIRequestContext,
  testInfo: TestInfo,
  userId: number,
  playerLevel: 'beginner' | 'intermediate' | 'advanced',
): Promise<void> {
  const admin = await createDevUserViaApi(request, testInfo, 'Level Assign Admin', true);
  const login = await request.post('/api/auth/dev-login', {
    data: {
      phoneNumber: `+31${admin.phoneLocal}`,
      displayName: admin.displayName,
      isAdmin: true,
    },
  });
  expect(login.ok()).toBeTruthy();
  const patch = await request.patch(`/api/player-levels/users/${userId}`, {
    data: { playerLevel },
  });
  expect(patch.ok()).toBeTruthy();
}

export async function createDevUserViaApi(
  request: APIRequestContext,
  testInfo: TestInfo,
  label: string,
  isAdmin = false,
  isTc = false,
): Promise<DevUser> {
  const displayName = uniqueName(testInfo, label);
  const phoneLocal = uniquePhoneLocal(testInfo, isAdmin ? 9 : isTc ? 6 : 2);
  const response = await request.post('/api/auth/dev-login', {
    data: {
      phoneNumber: `+31${phoneLocal}`,
      displayName,
      isAdmin,
      isTc,
    },
  });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  return {
    id: body.user.id,
    displayName,
    phoneLocal,
    isAdmin,
    isTc,
  };
}

export function daysFromNow(days: number, hour = 18) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date;
}

export function nextWeekday(jsDay: number, minDaysAhead = 1, hour = 18) {
  const date = new Date();
  const current = date.getDay();
  let delta = (jsDay - current + 7) % 7;
  if (delta < minDaysAhead) delta += 7;
  date.setDate(date.getDate() + delta);
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** `<select>` value for game-administrator day (0 = Monday … 6 = Sunday). */
export function assignmentDayOptionForDate(date: Date) {
  const jsDay = date.getDay();
  return String(jsDay === 0 ? 6 : jsDay - 1);
}

export function e2eTitle(testInfo: TestInfo, label: string) {
  return `E2E ${label} ${uniqueRunId(testInfo)}`;
}

/** ISO yyyy-mm-dd -> dd/MM/yyyy, matching the roster form's DatePicker. */
export function isoToEuropeanDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export function formatGameDateTimeForInput(date: Date) {
  // Must match the picker's dateFormat (dd/MM/yyyy HH:mm) in GameFormFields.
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export async function setCheckbox(page: Page, selector: string, checked = true) {
  const input = page.locator(selector);
  if ((await input.isChecked()) !== checked) {
    await page.locator(`label[for="${selector.replace('#', '')}"]`).click();
  }
}

/** POST /api/games/admin — call immediately before clicking Create Game. */
export function waitForAdminGameCreateResponse(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/games\/admin$/.test(new URL(response.url()).pathname)
  );
}

export async function createGameViaUi(page: Page, input: UiGameInput): Promise<GameFixture> {
  await page.goto('/games/new');
  await expect(page.getByRole('heading', { name: 'Create New Game' })).toBeVisible();

  const dateTime = input.dateTime || daysFromNow(2);
  const dateInput = page.getByPlaceholder('Select date and time');
  await dateInput.fill(formatGameDateTimeForInput(dateTime));
  await dateInput.press('Enter');
  await page.locator('#maxPlayers').fill(String(input.maxPlayers ?? 14));
  await page.locator('#paymentAmount').fill(input.paymentAmount ?? '5.00');
  await page.locator('#locationName').fill(input.locationName ?? 'E2E Sports Hall');
  await page.locator('#locationLink').fill(input.locationLink ?? 'https://maps.example/e2e');
  await page.locator('#title').fill(input.title);

  if (input.pricingMode === 'total_cost') {
    await setCheckbox(page, '#pricingMode');
  }
  const gameFormat =
    input.gameFormat ?? (input.withPositions ? 'positions' : 'recreational');
  await page.locator('#gameFormat').selectOption(gameFormat);
  const defaultDeadlineHours = gameFormat === 'positions' ? 24 : 5;
  await page.locator('#unregisterDeadlineHours').fill(
    String(input.unregisterDeadlineHours ?? defaultDeadlineHours),
  );
  if (input.readonly) {
    await setCheckbox(page, '#readonly');
  }

  const createResponsePromise = waitForAdminGameCreateResponse(page);
  await page.getByRole('button', { name: 'Create Game' }).click();
  const createResponse = await createResponsePromise;
  expect(createResponse.ok()).toBeTruthy();
  const body = (await createResponse.json()) as { id: number; title: string | null };
  expect(body.id).toBeGreaterThan(0);

  await expect(page).toHaveURL('/');

  return {
    id: body.id,
    title: body.title ?? input.title,
    dateTime,
  };
}

export async function switchToUser(page: Page, user: DevUser) {
  if (await page.getByRole('button', { name: 'Logout' }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  }
  return devLoginAs(page, user);
}

export async function registerForGameViaUi(page: Page, user: DevUser, gameId: number, expectedStatus = "You're in") {
  await switchToUser(page, user);
  await page.goto(`/game/${gameId}`);
  await page.getByRole('button', { name: 'Join Game' }).click();
  await expect(page.getByRole('heading', { name: 'Will you bring a volleyball?' })).toBeVisible();
  await page.getByRole('button', { name: /No, I won't bring one/ }).click();
  await expect(page.getByText(expectedStatus, { exact: true })).toBeVisible();
}

/** Game tag cannot be set through the mini-app UI; use for seasonal/special game E2E setup only. */
export async function updateGameTag(id: number, tag: string | null): Promise<void> {
  await pool.query(`update games set tag = $2 where id = $1`, [id, tag]);
}

/**
 * Mark a past game fully paid via admin payment requests and Bunq mock webhooks.
 * Requires Bunq integration enabled, unpaid registered participants, and admin on `page`.
 */
export async function markGameFullyPaidViaBunq(
  page: Page,
  gameId: number,
  participantUserIds: number[]
): Promise<void> {
  await page.goto(`/game/${gameId}`);
  await sendPaymentRequestsViaUi(page);
  for (const userId of participantUserIds) {
    const inquiryId = await getPaymentRequestIdForUserRegistration(gameId, userId);
    if (!inquiryId) {
      throw new Error(`markGameFullyPaidViaBunq: no payment request for game ${gameId} user ${userId}`);
    }
    await deliverBunqRequestInquiryAcceptedWebhook(inquiryId);
  }
  await page.reload();
  await expect(page.getByText('Payments collected by')).toBeVisible({ timeout: 30_000 });
}

export async function countRegistrations(gameId: number) {
  const result = await pool.query(`select count(*)::int as count from game_registrations where game_id = $1`, [gameId]);
  return result.rows[0].count as number;
}

/** Set a React controlled <input> value and fire input/change so ViewModel state updates. */
export async function setControlledInputValue(page: Page, selector: string, value: string) {
  await page.locator(selector).evaluate((el, val) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, val);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** PUT /api/games/admin/:gameId — await immediately before clicking Save Changes on edit form. */
export function waitForAdminGameUpdateResponse(page: Page, gameId: number) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname === `/api/games/admin/${gameId}`
  );
}

export async function cleanupE2eData() {
  // Spot-offer tables arrive with migration 0035; skip if not migrated yet.
  const spotTables = await pool.query(
    `select to_regclass('public.spot_offers') as spot_offers,
            to_regclass('public.spot_offer_invites') as spot_offer_invites`,
  );
  if (spotTables.rows[0]?.spot_offer_invites) {
    await pool.query(
      `delete from spot_offer_invites where spot_offer_id in (
         select so.id from spot_offers so
         inner join games g on g.id = so.game_id
         where g.title like 'E2E %'
       )`,
    );
  }
  if (spotTables.rows[0]?.spot_offers) {
    await pool.query(
      `delete from spot_offers where game_id in (select id from games where title like 'E2E %')`,
    );
  }
  await pool.query(`delete from payment_requests where payment_request_id like 'e2e-%'`);
  await pool.query(
    `delete from payment_requests where game_registration_id in (
       select gr.id from game_registrations gr
       inner join games g on g.id = gr.game_id
       where g.title like 'E2E %'
     )`,
  );
  await pool.query(`delete from game_registrations where game_id in (
     select id from games where title like 'E2E %' or created_by_id in (select id from users where display_name like 'E2E %')
   )`);
  await pool.query(`delete from spot_offers where game_id in (
     select id from games where title like 'E2E %' or created_by_id in (select id from users where display_name like 'E2E %')
   )`);
  await pool.query(`delete from roster_exception_dates where roster_id in (
     select id from rosters where created_by_id in (select id from users where display_name like 'E2E %')
   )`);
  await pool.query(`delete from game_administrators where user_id in (select id from users where display_name like 'E2E %')`);
  await pool.query(`delete from game_administrators where roster_id in (
     select id from rosters where created_by_id in (select id from users where display_name like 'E2E %')
   )`);
  await pool.query(`delete from rosters where created_by_id in (select id from users where display_name like 'E2E %')`);
  await pool.query(`delete from bunq_credentials where user_id in (select id from users where display_name like 'E2E %')`);
  await pool.query(`delete from games where title like 'E2E %' or created_by_id in (select id from users where display_name like 'E2E %')`);
  await pool.query(`delete from users where display_name like 'E2E %'`);
}

/** Hours from now, floored to the whole hour (stable for datetime pickers). */
export function hoursFromNow(hours: number) {
  const date = new Date();
  date.setTime(date.getTime() + hours * 3_600_000);
  date.setMinutes(0, 0, 0);
  return date;
}

/**
 * Post-leave-deadline game that is still in the private waitlist-walk window
 * (leave deadline hours > 5 so public T−5h has not hit yet).
 */
export function postDeadlineWaitlistWalkGameTime() {
  // Game in ~10h, leave freeze at T−12h ⇒ already frozen; public at T−5h ⇒ still walking.
  return {
    dateTime: hoursFromNow(10),
    unregisterDeadlineHours: 12,
    gameFormat: 'recreational' as const,
  };
}

/** Post-leave-deadline and already in public announce window (≤5h to game). */
export function postDeadlinePublicPhaseGameTime() {
  return {
    dateTime: hoursFromNow(3),
    unregisterDeadlineHours: 5,
    gameFormat: 'recreational' as const,
  };
}

/**
 * Retarget an existing upcoming game into a spot-offer timing window via Edit Game Settings.
 * Prefer this over creating with an awkward near-term datetime (picker flakiness).
 */
export async function setSpotOfferTimingViaUi(
  page: Page,
  gameId: number,
  timing: { dateTime: Date; unregisterDeadlineHours: number },
): Promise<void> {
  await page.goto(`/game/${gameId}/edit`);
  await expect(page.getByRole('heading', { name: 'Edit Game Settings' })).toBeVisible();
  const dateInput = page.getByPlaceholder('Select date and time');
  await dateInput.fill(formatGameDateTimeForInput(timing.dateTime));
  await dateInput.press('Enter');
  await page.locator('#unregisterDeadlineHours').fill(String(timing.unregisterDeadlineHours));
  const updatePromise = waitForAdminGameUpdateResponse(page, gameId);
  await page.getByRole('button', { name: 'Save Changes' }).click();
  const updateResponse = await updatePromise;
  expect(updateResponse.ok()).toBeTruthy();
  if (page.url().includes('/edit')) {
    await page.goto(`/game/${gameId}`);
  }
}

/** telegram_id required for private invite DMs (allowSms: false skips null). */
export async function setUserTelegramId(userId: number, telegramId: string): Promise<void> {
  await pool.query(`update users set telegram_id = $2 where id = $1`, [userId, telegramId]);
}

export async function getOpenSpotOfferId(gameId: number, offererUserId?: number): Promise<number | null> {
  const result = offererUserId
    ? await pool.query(
        `select id from spot_offers
         where game_id = $1 and offerer_user_id = $2 and fulfilled_by_user_id is null
         order by id desc limit 1`,
        [gameId, offererUserId],
      )
    : await pool.query(
        `select id from spot_offers
         where game_id = $1 and fulfilled_by_user_id is null
         order by id desc limit 1`,
        [gameId],
      );
  return (result.rows[0]?.id as number) ?? null;
}

export async function countSpotOfferInvites(offerId: number): Promise<number> {
  const result = await pool.query(
    `select count(*)::int as count from spot_offer_invites where spot_offer_id = $1`,
    [offerId],
  );
  return result.rows[0].count as number;
}

export async function getRegistrationOwner(
  gameId: number,
  createdAtOrderIndex: number,
): Promise<{ id: number; userId: number; guestName: string | null; createdAt: Date } | null> {
  const result = await pool.query(
    `select id, user_id as "userId", guest_name as "guestName", created_at as "createdAt"
     from game_registrations where game_id = $1
     order by created_at asc, id asc
     offset $2 limit 1`,
    [gameId, createdAtOrderIndex],
  );
  return result.rows[0] ?? null;
}

export async function listFulfilledSpotOffers(gameId: number): Promise<
  Array<{
    id: number;
    registrationId: number;
    offererUserId: number;
    fulfilledByUserId: number;
  }>
> {
  const result = await pool.query(
    `select id,
            registration_id as "registrationId",
            offerer_user_id as "offererUserId",
            fulfilled_by_user_id as "fulfilledByUserId"
     from spot_offers
     where game_id = $1 and fulfilled_by_user_id is not null
     order by id asc`,
    [gameId],
  );
  return result.rows;
}

const BUNQ_MOCK_CONTROL_ORIGIN = process.env.BUNQ_MOCK_CONTROL_ORIGIN ?? 'http://127.0.0.1:3999';
const BUNQ_MOCK_CONTROL_TOKEN = process.env.BUNQ_MOCK_CONTROL_TOKEN ?? 'e2e-bunq-mock-secret';

export async function resetBunqMock(): Promise<void> {
  const res = await fetch(`${BUNQ_MOCK_CONTROL_ORIGIN}/reset`, {
    method: 'POST',
    headers: { 'X-Bunq-Mock-Control-Token': BUNQ_MOCK_CONTROL_TOKEN },
  });
  if (!res.ok) {
    throw new Error(`resetBunqMock failed: HTTP ${res.status} ${await res.text()}`);
  }
}

export async function markBunqRequestInquiryAccepted(requestInquiryId: string): Promise<void> {
  const res = await fetch(`${BUNQ_MOCK_CONTROL_ORIGIN}/request-inquiries/${requestInquiryId}/mark-accepted`, {
    method: 'POST',
    headers: { 'X-Bunq-Mock-Control-Token': BUNQ_MOCK_CONTROL_TOKEN },
  });
  if (!res.ok) {
    throw new Error(`markBunqRequestInquiryAccepted failed: HTTP ${res.status} ${await res.text()}`);
  }
}

export async function deliverBunqRequestInquiryAcceptedWebhook(
  requestInquiryId: string,
  targetUrlOverride?: string
): Promise<void> {
  const res = await fetch(`${BUNQ_MOCK_CONTROL_ORIGIN}/webhooks/deliver-request-inquiry-accepted`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Bunq-Mock-Control-Token': BUNQ_MOCK_CONTROL_TOKEN,
    },
    body: JSON.stringify({
      requestInquiryId,
      ...(targetUrlOverride ? { targetUrlOverride } : {}),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    status?: number;
    responseSnippet?: string;
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(`deliverBunqRequestInquiryAcceptedWebhook failed: HTTP ${res.status} ${JSON.stringify(body)}`);
  }
  if (body.ok === false) {
    throw new Error(
      `Bunq mock could not POST webhook (target HTTP ${body.status ?? '?'}): ${body.responseSnippet ?? body.error ?? JSON.stringify(body)}`
    );
  }
}

/** Bunq payment_request_id after /games/admin/:id/payment-requests (primary registration row). */
export const BUNQ_E2E_PASSWORD = 'BunqE2E!Pass9';
export const BUNQ_E2E_API_KEY = 'e2e-bunq-api-key';
export const BUNQ_E2E_API_KEY_NAME = 'E2E Bunq Client';

export async function waitForBunqSettingsReady(page: Page, heading?: string | RegExp) {
  await expect(page.getByRole('heading', { name: heading ?? 'Bunq Settings' })).toBeVisible();
  await expect(page.getByText('Loading...')).toHaveCount(0, { timeout: 30_000 });
}

export async function openBunqSettingsFromGamesHome(page: Page) {
  await page.goto('/');
  await page.getByTitle('Bunq Settings').click();
  await waitForBunqSettingsReady(page);
}

export async function openBunqCredentialsForm(page: Page) {
  await page.getByRole('button', { name: 'Enable Bunq Integration' }).click();
  await expect(page.getByRole('heading', { name: 'Specify Bunq API Credentials' })).toBeVisible();
}

export async function fillBunqCredentialsForm(
  page: Page,
  credentials: { apiKey: string; apiKeyName: string; password: string }
) {
  await page.locator('#apiKey').fill(credentials.apiKey);
  await page.locator('#apiKeyName').fill(credentials.apiKeyName);
  await page.locator('.credentials-form #password').fill(credentials.password);
}

export async function submitBunqCredentialsForm(page: Page) {
  await page.getByRole('button', { name: 'Enable Integration' }).click();
}

export async function enableBunqIntegrationViaUi(page: Page): Promise<void> {
  await page.goto('/bunq-settings');
  await waitForBunqSettingsReady(page);

  if (await page.getByText(/Bunq integration is enabled/).isVisible().catch(() => false)) {
    return;
  }

  await openBunqCredentialsForm(page);
  await fillBunqCredentialsForm(page, {
    apiKey: BUNQ_E2E_API_KEY,
    apiKeyName: BUNQ_E2E_API_KEY_NAME,
    password: BUNQ_E2E_PASSWORD,
  });
  await submitBunqCredentialsForm(page);
  await expect(page.getByText(/Bunq integration enabled successfully/i)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Bunq integration is enabled/)).toBeVisible();
}

export async function disableBunqIntegrationViaUi(page: Page, confirm = true) {
  page.once('dialog', async (dialog) => {
    expect(dialog.type()).toBe('confirm');
    if (confirm) {
      await dialog.accept();
    } else {
      await dialog.dismiss();
    }
  });
  await page.getByRole('button', { name: 'Disable Integration' }).click();
}

export async function loadMonetaryAccountsViaUi(page: Page, password = BUNQ_E2E_PASSWORD) {
  await page.getByRole('button', { name: 'Choose account to receive payments to' }).click();
  await page.locator('#accountPassword').fill(password);
  await page.getByRole('button', { name: 'Load Accounts' }).click();
}

export async function installBunqWebhookViaUi(page: Page, password: string) {
  await page.getByRole('button', { name: 'Install Webhook' }).click();
  await expect(page.locator('.password-dialog-overlay').getByRole('heading', { name: 'Install Bunq Webhook' })).toBeVisible();
  await page.locator('.password-dialog-overlay').getByLabel('Password:').fill(password);
  await page.locator('.password-dialog-overlay').getByRole('button', { name: 'Submit' }).click();
}

export async function moveGameToPastViaUi(page: Page, gameId: number, pastDate = daysFromNow(-2)): Promise<void> {
  await page.goto(`/game/${gameId}/edit`);
  await expect(page.getByRole('heading', { name: 'Edit Game Settings' })).toBeVisible();
  const dateInput = page.getByPlaceholder('Select date and time');
  await dateInput.fill(formatGameDateTimeForInput(pastDate));
  await dateInput.press('Enter');
  const updatePromise = waitForAdminGameUpdateResponse(page, gameId);
  await page.getByRole('button', { name: 'Save Changes' }).click();
  const updateResponse = await updatePromise;
  expect(updateResponse.ok()).toBeTruthy();
  if (page.url().includes('/edit')) {
    await page.goto(`/game/${gameId}`);
  }
  await expect(page).toHaveURL(new RegExp(`/game/${gameId}(\\?refresh=\\d+)?$`));
}

export async function addParticipantViaUi(page: Page, displayName: string) {
  await page.locator('.admin-actions').getByRole('button', { name: 'Add Participant' }).click();
  await page.getByPlaceholder('Search users to add...').fill(displayName);
  await page.getByText(displayName, { exact: true }).click();
  await expect(page.locator('.player-item').filter({ hasText: displayName })).toBeVisible();
}

export async function enableBunqIntegrationForUserViaUi(page: Page, userId: number): Promise<void> {
  await page.goto(`/bunq-settings/user/${userId}`);
  await waitForBunqSettingsReady(page);

  if (await page.getByText(/Bunq integration is enabled/).isVisible().catch(() => false)) {
    return;
  }

  await openBunqCredentialsForm(page);
  await fillBunqCredentialsForm(page, {
    apiKey: BUNQ_E2E_API_KEY,
    apiKeyName: BUNQ_E2E_API_KEY_NAME,
    password: BUNQ_E2E_PASSWORD,
  });
  await submitBunqCredentialsForm(page);
  await expect(page.getByText(/Bunq integration enabled successfully/i)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Bunq integration is enabled/)).toBeVisible();
}

export async function submitSendPaymentRequestsPassword(page: Page, password: string) {
  const sendBtn = page.getByTitle('Send payment requests to unpaid players');
  await expect(sendBtn).toBeVisible({ timeout: 30_000 });
  await sendBtn.click();
  await expect(page.locator('.password-dialog-overlay').getByLabel('Password:')).toBeVisible();
  await page.locator('.password-dialog-overlay').getByLabel('Password:').fill(password);
  await page.locator('.password-dialog-overlay').getByRole('button', { name: 'Submit' }).click();
}

export async function dismissPaymentRequestsSentDialog(page: Page, expectedCount?: number) {
  const paymentSentDialog = page.getByRole('dialog').filter({ hasText: 'Payment requests sent' });
  if (expectedCount !== undefined) {
    await expect(
      paymentSentDialog.getByText(new RegExp(`${expectedCount} payment requests sent successfully`))
    ).toBeVisible({ timeout: 60_000 });
  } else {
    await expect(paymentSentDialog.getByText(/payment requests sent successfully/i)).toBeVisible({ timeout: 60_000 });
  }
  await paymentSentDialog.getByRole('button', { name: 'OK' }).click();
}

export async function sendPaymentRequestsViaUi(page: Page, password = BUNQ_E2E_PASSWORD): Promise<void> {
  await submitSendPaymentRequestsPassword(page, password);
  await dismissPaymentRequestsSentDialog(page);
  await expect(page.getByText('Payments collected by')).toBeVisible({ timeout: 30_000 });
}

export async function submitCheckPaymentStatusForGame(page: Page, password = BUNQ_E2E_PASSWORD): Promise<void> {
  const checkButton = page.locator('.check-payments-button');
  await expect(checkButton).toBeVisible({ timeout: 30_000 });

  await expect
    .poll(
      async () => {
        await checkButton.click();
        return page.locator('.password-dialog-overlay #password').isVisible();
      },
      { timeout: 15_000, message: 'password dialog should open for per-game payment check' }
    )
    .toBe(true);

  await page.locator('.password-dialog-overlay #password').fill(password);
  await page.locator('.password-dialog-overlay').getByRole('button', { name: 'Submit' }).click();
}

export async function dismissPaymentCheckCompletedDialog(page: Page): Promise<void> {
  const dialog = page.locator('.dialog-overlay').filter({ hasText: 'Payment check completed' });
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await dialog.locator('.dialog-btn.ok').click();
}

export async function confirmDialog(page: Page): Promise<void> {
  await page.locator('.dialog-overlay .dialog-btn.ok').click();
}

export async function togglePlayerPaidStatusViaUi(
  page: Page,
  displayName: string,
  options?: { confirm?: boolean }
): Promise<void> {
  const confirm = options?.confirm ?? true;
  const row = page.locator('.player-item').filter({ hasText: displayName });
  await row.locator('.paid-status').click();
  if (confirm) {
    await expect(page.locator('.dialog-overlay .dialog-message')).toContainText(/Mark|Unmark/);
    await confirmDialog(page);
  }
}

export async function getPaymentRequestIdForUserRegistration(gameId: number, userId: number): Promise<string | null> {
  const result = await pool.query(
    `select pr.payment_request_id::text as payment_request_id
     from payment_requests pr
     inner join game_registrations gr on gr.id = pr.game_registration_id
     where gr.game_id = $1 and gr.user_id = $2 and gr.guest_name is null
     order by pr.id desc
     limit 1`,
    [gameId, userId]
  );
  return (result.rows[0]?.payment_request_id as string) ?? null;
}

export async function closeDbPool() {
  await pool.end();
}


export type UiRosterInput = {
  dayOfWeek: number;
  timeOfDay: string;
  startDate: string;
  endDate: string;
  gameFormat?: 'recreational' | 'positions';
  maxPlayers?: number;
  unregisterDeadlineHours?: number;
  paymentAmount?: number; // cents
  pricingMode?: 'per_participant' | 'total_cost';
  locationName?: string | null;
  locationLink?: string | null;
  title?: string;
  exceptionDates?: string[];
  administrators?: DevUser[];
};

/** POST /api/rosters — call immediately before clicking Create Roster. */
export function waitForRosterCreateResponse(page: Page) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/rosters$/.test(new URL(response.url()).pathname)
  );
}

/**
 * Create a roster through the New Roster form (the caller must already be
 * logged in as a global admin on `page`). Sync runs server-side, so the
 * returned `sync` counts reflect generated games, as with the API.
 */
export async function createRosterViaUi(
  page: Page,
  testInfo: TestInfo,
  input: UiRosterInput,
): Promise<{ id: number; sync: { created: number; updated: number; deleted: number } }> {
  await page.goto('/rosters/new');
  await expect(page.getByRole('heading', { name: 'New Roster' })).toBeVisible();

  await page.locator('#dayOfWeek').selectOption(String(input.dayOfWeek));
  await page.locator('#timeOfDay').fill(input.timeOfDay);
  await page.locator('#startDate').fill(isoToEuropeanDate(input.startDate));
  await page.locator('#startDate').press('Enter');
  await page.locator('#endDate').fill(isoToEuropeanDate(input.endDate));
  await page.locator('#endDate').press('Enter');
  for (const exceptionDate of input.exceptionDates ?? []) {
    await page.locator('#newExceptionDate').fill(isoToEuropeanDate(exceptionDate));
    await page.locator('#newExceptionDate').press('Enter');
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(
      page.locator('.exception-item').filter({ hasText: exceptionDate })
    ).toBeVisible();
  }
  if (input.gameFormat) {
    await page.locator('#gameFormat').selectOption(input.gameFormat);
  }
  await page.locator('#maxPlayers').fill(String(input.maxPlayers ?? 10));
  await page.locator('#unregisterDeadlineHours').fill(
    String(input.unregisterDeadlineHours ?? 5),
  );
  if (input.pricingMode) {
    await page.locator('#pricingMode').selectOption(input.pricingMode);
  }
  await page
    .locator('#paymentAmount')
    .fill(((input.paymentAmount ?? 500) / 100).toFixed(2));
  if (input.locationName != null) {
    await page.locator('#locationName').fill(input.locationName);
  }
  if (input.locationLink != null) {
    await page.locator('#locationLink').fill(input.locationLink);
  }
  await page.locator('#title').fill(input.title ?? e2eTitle(testInfo, 'Roster'));
  for (const administrator of input.administrators ?? []) {
    await page
      .getByPlaceholder('Search users to add as administrators...')
      .fill(administrator.displayName);
    const result = page
      .locator('.user-search-item')
      .filter({ hasText: administrator.displayName })
      .first();
    await expect(result).toBeVisible();
    await result.click();
    await expect(
      page.locator('.administrator-item').filter({ hasText: administrator.displayName })
    ).toBeVisible();
  }

  const createResponsePromise = waitForRosterCreateResponse(page);
  await page.getByRole('button', { name: 'Create Roster' }).click();
  const createResponse = await createResponsePromise;
  expect(createResponse.ok()).toBeTruthy();
  const body = (await createResponse.json()) as {
    id: number;
    sync: { created: number; updated: number; deleted: number };
  };
  expect(body.id).toBeGreaterThan(0);

  await expect(page).toHaveURL(/\/rosters$/);

  return { id: body.id, sync: body.sync };
}

export async function listRosterGames(rosterId: number): Promise<Array<{ id: number; dateTime: Date; maxPlayers: number; rosterId: number | null }>> {
  const result = await pool.query(
    `select id, date_time as "dateTime", max_players as "maxPlayers", roster_id as "rosterId"
       from games where roster_id = $1 order by date_time`,
    [rosterId],
  );
  return result.rows;
}

export async function getGameById(gameId: number): Promise<Record<string, unknown> | null> {
  const result = await pool.query(`select * from games where id = $1`, [gameId]);
  return result.rows[0] ?? null;
}

/** Insert a registration plus a payment request row directly (payment-guard setup). */
export async function insertRegistrationWithPaymentRequest(gameId: number, userId: number): Promise<void> {
  const registration = await pool.query(
    `insert into game_registrations (game_id, user_id) values ($1, $2) returning id`,
    [gameId, userId],
  );
  await pool.query(
    `insert into payment_requests
       (game_registration_id, user_id, amount_cents, payment_request_id, payment_link, monetary_account_id)
     values ($1, $2, 500, $3, 'https://bunq.example/e2e', 1)`,
    [registration.rows[0].id, userId, `e2e-payment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`],
  );
}

/**
 * Retarget an existing game's date directly in the DB. Needed only for
 * states neither sync nor the UI can produce: roster sync creates future
 * games only, and the Edit Game Settings form is read-only for
 * roster-linked games (detaching would drop the roster link). Prefer
 * letting sync create the game, then retargeting its date here.
 */
export async function setGameDateTimeDirectly(gameId: number, dateTime: Date): Promise<void> {
  await pool.query(`update games set date_time = $2 where id = $1`, [gameId, dateTime]);
}

/**
 * Named mid-test screenshot attached to the test report.
 * `screenshot: 'on'` in playwright.config.ts only captures the final state,
 * so capture every distinct mid-test UI state explicitly (after the assertion
 * that proves it is on screen, before the next action). One per distinct
 * state only — never duplicate a state already captured, and never call
 * this after the final UI action, which `screenshot: 'on'` already captures
 * automatically. Native dialogs (window.confirm) cannot be captured —
 * screenshot before and after.
 */
export async function attachScreenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await testInfo.attach(name, {
    body: await page.screenshot({
      fullPage: true,
      // Keep the header at the document top even when the test has scrolled.
      style: '.app-header { position: static !important; }',
    }),
    contentType: 'image/png',
  });
}
