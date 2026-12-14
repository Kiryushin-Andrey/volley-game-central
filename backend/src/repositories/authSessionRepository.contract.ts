import { after, before, describe, it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AuthSessionRepository } from './authSessionRepository';

/**
 * The AuthSessionRepository contract: one set of tests that every implementation must pass, run once per storage by
 * authSessionRepository.test.ts. The sessions under test get phone numbers starting with this run's prefix, and the
 * harness deletes them all afterwards, so the suite can run against a development database.
 *
 * Sessions are aged on purpose (create() takes a createdAt), because the interesting questions are about time:
 * the rate-limit window, the resend cooldown, and deleting by age.
 */
export type ContractHarness = {
  name: string;
  repo: AuthSessionRepository;
  /** False skips the suite (no database reachable). */
  available(): Promise<boolean>;
  /** Migrations or schema, before the first test. */
  setup(): Promise<void>;
  /** Delete every session whose phoneNumber starts with `prefix`. */
  cleanup(prefix: string): Promise<void>;
  /** Close connections after the suite. */
  close(): Promise<void>;
};

export function authSessionRepositoryContract(h: ContractHarness) {
  describe(`AuthSessionRepository contract: ${h.name}`, () => {
    const prefix = `contract-${h.name}-${Date.now()}-`;
    let up = false;
    let n = 0;
    const phone = (label: string) => `+31${prefix}${label}-${n++}`;
    const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
    const skipUnlessUp = (t: TestContext) => {
      if (!up) t.skip(`no ${h.name} reachable`);
      return up;
    };
    const newSession = (phoneNumber: string, extra: { authCode?: string | null; createdAt?: Date } = {}) =>
      h.repo.create({ id: randomUUID(), phoneNumber, authCode: extra.authCode ?? '123456', createdAt: extra.createdAt });

    before(async () => {
      up = await h.available();
      if (up) await h.setup();
    });
    after(async () => {
      if (up) await h.cleanup(prefix);
      await h.close();
    });

    it('creates a session with its defaults, and finds it by id', async (t) => {
      if (!skipUnlessUp(t)) return;
      const at = new Date('2026-12-14T10:00:00.123Z');
      const created = await newSession(phone('create'), { createdAt: at });
      assert.equal(typeof created.id, 'string');
      assert.ok(created.id.length > 0);
      assert.equal(created.authCode, '123456');
      assert.equal(created.creatingNewUser, false);
      assert.equal(created.createdAt?.getTime(), at.getTime());
      assert.deepEqual(await h.repo.findById(created.id), created);
    });

    it('gives each session a new id, and returns null for ids that do not exist', async (t) => {
      if (!skipUnlessUp(t)) return;
      const a = await newSession(phone('id-a'));
      const b = await newSession(phone('id-b'));
      assert.notEqual(a.id, b.id);
      assert.equal(await h.repo.findById(randomUUID()), null);
    });

    it('counts only the sessions created after the window start', async (t) => {
      if (!skipUnlessUp(t)) return;
      const p = phone('count');
      const since = minutesAgo(120);
      assert.equal(await h.repo.countRecent(p, since), 0, 'none yet');
      await newSession(p, { createdAt: minutesAgo(180) }); // outside the window
      await newSession(p, { createdAt: minutesAgo(90) }); // inside
      await newSession(p, { createdAt: minutesAgo(1) }); // inside
      await newSession(phone('other'), { createdAt: minutesAgo(1) }); // another phone
      assert.equal(await h.repo.countRecent(p, since), 2);
    });

    it('finds the newest session for a phone, for the resend cooldown', async (t) => {
      if (!skipUnlessUp(t)) return;
      const p = phone('latest');
      assert.equal(await h.repo.findLatest(p), null);
      const older = await newSession(p, { createdAt: minutesAgo(30) });
      const newest = await newSession(p, { createdAt: minutesAgo(1) });
      const found = await h.repo.findLatest(p);
      assert.equal(found?.id, newest.id);
      assert.notEqual(found?.id, older.id);
    });

    it('deletes only the older sessions of one phone, and says how many went', async (t) => {
      if (!skipUnlessUp(t)) return;
      const p = phone('purge');
      const other = phone('purge-other');
      const before = minutesAgo(60);
      await newSession(p, { createdAt: minutesAgo(120) });
      await newSession(p, { createdAt: minutesAgo(90) });
      await newSession(p, { createdAt: minutesAgo(10) });
      await newSession(other, { createdAt: minutesAgo(120) });
      assert.equal(await h.repo.deleteOlderThan(p, before), 2);
      assert.equal(await h.repo.countRecent(p, new Date(0)), 1, 'the young one stays');
      assert.equal(await h.repo.countRecent(other, new Date(0)), 1, 'another phone is untouched');
      assert.equal(await h.repo.deleteOlderThan(p, before), 0, 'nothing left to delete');
    });

    it('erases the code but keeps the session when it is invalidated', async (t) => {
      if (!skipUnlessUp(t)) return;
      const s = await newSession(phone('invalidate'));
      await h.repo.invalidateCode(s.id);
      const after = await h.repo.findById(s.id);
      assert.equal(after?.authCode, null);
      assert.equal(after?.creatingNewUser, false, 'the rest of the session stays');
    });

    it('marks a session as creating a new user, erasing the code', async (t) => {
      if (!skipUnlessUp(t)) return;
      const s = await newSession(phone('creating'));
      await h.repo.startCreatingNewUser(s.id);
      const after = await h.repo.findById(s.id);
      assert.equal(after?.creatingNewUser, true);
      assert.equal(after?.authCode, null);
    });

    it('consumes a session: no code, no flag', async (t) => {
      if (!skipUnlessUp(t)) return;
      const s = await newSession(phone('consume'));
      await h.repo.startCreatingNewUser(s.id);
      await h.repo.consume(s.id);
      const after = await h.repo.findById(s.id);
      assert.equal(after?.authCode, null);
      assert.equal(after?.creatingNewUser, false);
    });
  });
}