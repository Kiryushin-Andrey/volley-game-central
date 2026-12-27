import { expect, test, type Page } from '@playwright/test';
import {
  attachScreenshot,
  cleanupE2eData,
  createDevUserViaApi,
  createRosterViaUi,
  devLoginAs,
  e2eTitle,
  getGameById,
  insertRegistrationWithPaymentRequest,
  setGameDateTimeDirectly,
  daysFromNow,
  addParticipantViaUi,
  listRosterGames,
  nextWeekday,
  registerForGameViaUi,
  switchToUser,
  waitForBackend,
  isoToEuropeanDate,
} from './support/fixtures';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function isoDate(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

/** Monday-based dayOfWeek (0..6) for a JS weekday (0=Sunday..6=Saturday). */
function mondayBased(jsDay: number): number {
  return jsDay === 0 ? 6 : jsDay - 1;
}

function acceptDialogs(page: Page) {
  page.on('dialog', (dialog) => dialog.accept());
}

test.describe('recurring rosters', () => {
  test.beforeEach(async ({ request }) => {
    await waitForBackend(request);
    await cleanupE2eData();
  });

  test('E2E-ROSTER-001 global admin creates a roster via UI; cards show weekday+time and format; games are generated', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster List Admin', true);
    await devLoginAs(page, admin);

    const first = nextWeekday(2, 1, 20); // next Tuesday
    const end = new Date(first);
    end.setDate(end.getDate() + 21);

    await page.goto('/rosters');
    await expect(page.getByRole('heading', { name: 'Rosters' })).toBeVisible();
    await expect(page.getByText('No rosters yet.')).toBeVisible();
    await attachScreenshot(page, testInfo, '001-rosters-empty');
    await page.getByRole('button', { name: 'New Roster' }).click();
    await expect(page.getByRole('heading', { name: 'New Roster' })).toBeVisible();

    await page.locator('#dayOfWeek').selectOption(String(mondayBased(first.getDay())));
    await page.locator('#timeOfDay').fill('20:00');
    await page.locator('#startDate').fill(isoToEuropeanDate(isoDate(first)));
    await page.locator('#startDate').press('Enter');
    await page.locator('#endDate').fill(isoToEuropeanDate(isoDate(end)));
    await page.locator('#endDate').press('Enter');
    await page.locator('#maxPlayers').fill('12');
    await page.locator('#paymentAmount').fill('5.00');
    await page.locator('#locationName').fill('E2E Sports Hall');
    await page.locator('#gameFormat').selectOption('positions');
    await expect(page.locator('#gameFormat')).toHaveValue('positions');
    await expect(page.locator('#maxPlayers')).toHaveValue('12');
    await attachScreenshot(page, testInfo, '001-roster-form-filled');

    const responsePromise = page.waitForResponse(
      (r) => r.request().method() === 'POST' && /\/api\/rosters$/.test(new URL(r.url()).pathname),
    );
    await page.getByRole('button', { name: 'Create Roster' }).click();
    const response = await responsePromise;
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.sync.created).toBeGreaterThanOrEqual(3);

    await expect(page).toHaveURL(/\/rosters$/);
    const card = page.locator('.roster-card').first();
    await expect(card).toContainText('Tuesday 20:00');
    // Cards look like game cards: weekday+time, then a location tag, and
    // the type is encoded by the left border (yellow = positions).
    await expect(card).toContainText('E2E Sports Hall');
    await expect(card).toHaveClass(/with-positions/);
    await expect(card.locator('.roster-card-info')).toContainText('Tuesday 20:00');
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/rosters/${body.id}/edit`));
    await expect(page.getByRole('heading', { name: 'Edit Roster' })).toBeVisible();

    const games = await listRosterGames(body.id);
    expect(games.length).toBe(body.sync.created);
    expect(games.every((g) => g.maxPlayers === 12)).toBeTruthy();
  });

  test('E2E-ROSTER-002 editing a roster propagates to future games; exception dates remove occurrences', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Edit Admin', true);
    const first = nextWeekday(3, 1, 20); // next Thursday
    const end = new Date(first);
    end.setDate(end.getDate() + 14);
    const second = new Date(first);
    second.setDate(second.getDate() + 7);

    await devLoginAs(page, admin);
    const { id, sync } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(end),
      title: e2eTitle(testInfo, 'Roster Edit'),
    });
    expect(sync.created).toBe(3);

    await page.goto(`/rosters/${id}/edit`);
    await expect(page.getByRole('heading', { name: 'Edit Roster' })).toBeVisible();
    await expect(page.locator('#maxPlayers')).toHaveValue('10');
    await attachScreenshot(page, testInfo, '002-roster-edit-form-loaded');

    await page.locator('#maxPlayers').fill('16');
    await page.locator('#newExceptionDate').fill(isoToEuropeanDate(isoDate(second)));
    await page.locator('#newExceptionDate').press('Enter');
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(page.locator('.exception-item')).toContainText(isoDate(second));
    await attachScreenshot(page, testInfo, '002-roster-edit-exception-added');

    const responsePromise = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname === `/api/rosters/${id}`,
    );
    await page.getByRole('button', { name: 'Save Roster' }).click();
    const response = await responsePromise;
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.sync).toMatchObject({ created: 0, updated: 2, deleted: 1 });
    await expect(page).toHaveURL(/\/rosters$/);

    const games = await listRosterGames(id);
    expect(games.length).toBe(2);
    expect(games.every((g) => g.maxPlayers === 16)).toBeTruthy();
  });

  test('E2E-ROSTER-003 deleting a roster removes its future generated games', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Delete Admin', true);
    const first = nextWeekday(3, 1, 20); // next Wednesday
    const end = new Date(first);
    end.setDate(end.getDate() + 14);
    await devLoginAs(page, admin);
    const { id } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(end),
      title: e2eTitle(testInfo, 'Roster Delete'),
    });
    expect((await listRosterGames(id)).length).toBe(3);

    acceptDialogs(page);
    await page.goto('/rosters');
    const card = page.locator('.roster-card').filter({ hasText: 'Wednesday 20:00' }).first();
    await expect(card).toBeVisible();
    await attachScreenshot(page, testInfo, '003-rosters-list-before-delete');
    await card.click();
    await expect(page.getByRole('heading', { name: 'Edit Roster' })).toBeVisible();
    await attachScreenshot(page, testInfo, '003-roster-edit-before-delete');
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/rosters$/);
    await expect(page.locator('.roster-card')).toHaveCount(0);
    expect(await listRosterGames(id)).toEqual([]);
  });

  test('E2E-ROSTER-004 non-admin is redirected away from /rosters', async ({ page, request }, testInfo) => {
    const user = await createDevUserViaApi(request, testInfo, 'Roster Non Admin');
    await devLoginAs(page, user);
    await page.goto('/rosters');
    await expect(page).toHaveURL(/\/$/);
  });

  test('E2E-ROSTER-005 roster-linked game edit is read-only until detached', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Link Admin', true);
    const first = nextWeekday(4, 1, 20);
    await devLoginAs(page, admin);
    const { id } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(first),
      maxPlayers: 10,
      title: e2eTitle(testInfo, 'Roster Linked'),
    });
    const [game] = await listRosterGames(id);
    expect(game).toBeTruthy();

    acceptDialogs(page);
    await page.goto(`/game/${game.id}/edit`);
    await expect(page.getByRole('heading', { name: 'Edit Game Settings' })).toBeVisible();
    await expect(page.locator('#maxPlayers')).toBeDisabled();
    await expect(page.locator('#gameFormat')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Detach' })).toBeVisible();
    await attachScreenshot(page, testInfo, '005-game-edit-read-only');

    await page.getByRole('button', { name: 'Detach' }).click();
    await expect(page.locator('#maxPlayers')).toBeEnabled();
    const after = await getGameById(game.id);
    expect(after?.roster_id).toBeNull();
  });

  test('E2E-ROSTER-006 roster-assigned admin authorization and participant management (future, readonly, past)', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Assign Admin', true);
    const assignee = await createDevUserViaApi(request, testInfo, 'Roster Assigned Admin');
    const outsider = await createDevUserViaApi(request, testInfo, 'Roster Outsider');
    const participant = await createDevUserViaApi(request, testInfo, 'Roster Assigned Participant');
    const first = nextWeekday(1, 1, 20); // next Monday
    const end = new Date(first);
    end.setDate(end.getDate() + 14); // three Monday occurrences
    await devLoginAs(page, admin);
    const { id, sync } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(end),
      title: e2eTitle(testInfo, 'Roster Authz'),
      administrators: [assignee],
    });
    expect(sync.created).toBe(3);
    const games = await listRosterGames(id);
    expect(games).toHaveLength(3);
    const [futureGame, readonlyGame, pastGame] = games;

    // Future game: assigned admin manages it (delete only, no game settings);
    // an unassigned user gets neither. (Former ROSTER-006 / ADMIN-006.)
    await switchToUser(page, assignee);
    await page.goto(`/game/${futureGame.id}`);
    await expect(page.getByTitle('Delete Game')).toBeVisible();
    await expect(page.getByTitle('Edit Game Settings')).toHaveCount(0);
    await attachScreenshot(page, testInfo, '006-assigned-admin-game-delete-only');

    await switchToUser(page, outsider);
    await page.goto(`/game/${futureGame.id}`);
    await expect(page.getByTitle('Delete Game')).toHaveCount(0);
    await expect(page.getByTitle('Edit Game Settings')).toHaveCount(0);

    // Readonly game: participant management requires a past or readonly
    // game; mark readonly as the global admin (assigned admins cannot open
    // game settings), then the assigned admin adds and removes a player.
    // (Former ROSTER-010.)
    await switchToUser(page, admin);
    await page.goto(`/game/${readonlyGame.id}/edit`);
    await page.locator('label[for="readonly"]').click();
    await expect(page.locator('#readonly')).toBeChecked();
    await attachScreenshot(page, testInfo, '006-edit-game-readonly-enabled');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/game/${readonlyGame.id}`));

    await switchToUser(page, assignee);
    await page.goto(`/game/${readonlyGame.id}`);
    await addParticipantViaUi(page, participant.displayName);
    await attachScreenshot(page, testInfo, '006-assigned-admin-readonly-player-added');

    const readonlyRow = page.locator('.player-item').filter({ hasText: participant.displayName }).first();
    await readonlyRow.getByRole('button', { name: 'Remove player' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await attachScreenshot(page, testInfo, '006-assigned-admin-readonly-remove-confirm-dialog');
    await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.player-item').filter({ hasText: participant.displayName })).toHaveCount(0);

    // Past, non-readonly game: retarget the third occurrence into the past
    // directly (sync never generates past games and the edit form is
    // read-only for roster-linked games), then the assigned admin adds
    // and removes a player. (Former ROSTER-011.)
    await setGameDateTimeDirectly(pastGame.id, daysFromNow(-2, 20));
    await page.goto(`/game/${pastGame.id}`);
    await expect(page.getByTitle('Add Participant')).toBeVisible();
    await attachScreenshot(page, testInfo, '006-assigned-admin-past-game-before-add');
    await addParticipantViaUi(page, participant.displayName);
    await attachScreenshot(page, testInfo, '006-past-player-added');

    const pastRow = page.locator('.player-item').filter({ hasText: participant.displayName }).first();
    await pastRow.getByRole('button', { name: 'Remove player' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    // Same remove-confirm dialog as the readonly phase; final state is
    // captured by screenshot: 'on'.
    await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.player-item').filter({ hasText: participant.displayName })).toHaveCount(0);
  });

  test('E2E-ROSTER-007 future game with registrations shows the three-choice removal dialog', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Cancel Admin', true);
    const player = await createDevUserViaApi(request, testInfo, 'Roster Cancel Player');
    const first = nextWeekday(1, 1, 20);
    await devLoginAs(page, admin);
    const { id } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(first),
      title: e2eTitle(testInfo, 'Roster Cancel'),
    });
    const [game] = await listRosterGames(id);
    await registerForGameViaUi(page, player, game.id);

    await switchToUser(page, admin);
    await page.goto(`/game/${game.id}`);
    await expect(page.locator('.player-item').filter({ hasText: player.displayName }).first()).toBeVisible();
    await attachScreenshot(page, testInfo, '007-game-details-with-registration');
    await page.getByRole('button', { name: 'Delete' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Keep game' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel & notify players' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Delete without notifications' })).toBeVisible();
    await attachScreenshot(page, testInfo, '007-removal-choice-dialog');

    await dialog.getByRole('button', { name: 'Cancel & notify players' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await getGameById(game.id)).toBeNull();
  });

  test('E2E-ROSTER-008 future game without registrations deletes without the notification dialog', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Plain Delete Admin', true);
    const first = nextWeekday(2, 1, 20);
    await devLoginAs(page, admin);
    const { id } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(first),
      title: e2eTitle(testInfo, 'Roster Plain Delete'),
    });
    const [game] = await listRosterGames(id);

    await page.goto(`/game/${game.id}`);
    await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible();
    await attachScreenshot(page, testInfo, '008-game-details-before-delete');
    await page.getByRole('button', { name: 'Delete' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel & notify players' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'OK' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await getGameById(game.id)).toBeNull();
  });

  test('E2E-ROSTER-009 game with payment requests cannot be deleted', async ({ page, request }, testInfo) => {
    const admin = await createDevUserViaApi(request, testInfo, 'Roster Payment Guard Admin', true);
    const player = await createDevUserViaApi(request, testInfo, 'Roster Payment Guard Player');
    const first = nextWeekday(3, 1, 20);
    await devLoginAs(page, admin);
    const { id } = await createRosterViaUi(page, testInfo, {
      dayOfWeek: mondayBased(first.getDay()),
      timeOfDay: '20:00',
      startDate: isoDate(first),
      endDate: isoDate(first),
      title: e2eTitle(testInfo, 'Roster Payment Guard'),
    });
    const [game] = await listRosterGames(id);
    await insertRegistrationWithPaymentRequest(game.id, player.id);

    const relogin = await request.post('/api/auth/dev-login', {
      data: { phoneNumber: `+31${admin.phoneLocal}`, displayName: admin.displayName, isAdmin: true },
    });
    expect(relogin.ok()).toBeTruthy();
    const response = await request.delete(`/api/games/admin/${game.id}`);
    expect(response.status()).toBe(409);
    expect(await getGameById(game.id)).not.toBeNull();
  });
});
