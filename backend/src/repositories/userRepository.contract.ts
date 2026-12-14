import { after, before, describe, it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { UserRepository } from './userRepository';

/**
 * The UserRepository contract: one set of tests that every implementation must pass, run once per storage by
 * userRepository.test.ts. If Postgres and Neo4j both pass it, the routes cannot tell which one they are talking to.
 *
 * Every user a test creates has a telegramId starting with this run's prefix, and the harness deletes them all
 * afterwards, so the suite can run against a development database.
 */
export type ContractHarness = {
  name: string;
  repo: UserRepository;
  /** False skips the suite (no database reachable). */
  available(): Promise<boolean>;
  /** Migrations or schema, before the first test. */
  setup(): Promise<void>;
  /** Delete every user whose telegramId starts with `prefix`. */
  cleanup(prefix: string): Promise<void>;
  /** Close connections after the suite. */
  close(): Promise<void>;
};

export function userRepositoryContract(h: ContractHarness) {
  describe(`UserRepository contract: ${h.name}`, () => {
    const prefix = `contract-${h.name}-${Date.now()}-`;
    let up = false;
    let n = 0;
    const tg = (label: string) => `${prefix}${label}-${n++}`;
    const skipUnlessUp = (t: TestContext) => {
      if (!up) t.skip(`no ${h.name} reachable`);
      return up;
    };
    const newUser = (label: string, extra: Partial<{ displayName: string; telegramUsername: string | null; avatarUrl: string | null }> = {}) =>
      h.repo.insertTelegramUser({
        telegramId: tg(label),
        displayName: extra.displayName ?? `Contract ${label}`,
        telegramUsername: extra.telegramUsername ?? null,
        avatarUrl: extra.avatarUrl ?? null,
      });

    before(async () => {
      up = await h.available();
      if (up) await h.setup();
    });
    after(async () => {
      if (up) await h.cleanup(prefix);
      await h.close();
    });

    it('creates a Telegram user with the defaults, and finds it by id and by telegramId', async (t) => {
      if (!skipUnlessUp(t)) return;
      const created = await newUser('create', { displayName: 'Anna Smit', telegramUsername: 'anna_s', avatarUrl: 'https://example.com/a.png' });
      assert.equal(typeof created.id, 'number');
      assert.equal(created.displayName, 'Anna Smit');
      assert.equal(created.telegramUsername, 'anna_s');
      assert.equal(created.avatarUrl, 'https://example.com/a.png');
      assert.deepEqual(
        [created.isAdmin, created.isTc, created.blockReason, created.blockedById, created.playerLevel, created.playerLevelSetById, created.playerLevelSetAt, created.prevDisplayNames, created.phoneNumber],
        [false, false, null, null, null, null, null, null, null],
      );
      assert.ok(created.createdAt instanceof Date);
      assert.deepEqual(await h.repo.findById(created.id), created);
      assert.deepEqual(await h.repo.findByTelegramId(created.telegramId!), created);
    });

    it('gives each new user a new id', async (t) => {
      if (!skipUnlessUp(t)) return;
      const a = await newUser('id-a');
      const b = await newUser('id-b');
      assert.notEqual(a.id, b.id);
    });

    it('returns null for users that do not exist', async (t) => {
      if (!skipUnlessUp(t)) return;
      assert.equal(await h.repo.findById(2_000_000_000), null);
      assert.equal(await h.repo.findByTelegramId(`${prefix}nobody`), null);
      assert.equal(await h.repo.updateDisplayName(2_000_000_000, 'x', ''), null);
      assert.equal(await h.repo.unblock(2_000_000_000), null);
      assert.equal(await h.repo.findWithPlayerLevel(2_000_000_000), null);
    });

    it('updates the Telegram profile, and null clears a field', async (t) => {
      if (!skipUnlessUp(t)) return;
      const u = await newUser('profile', { displayName: 'Old', telegramUsername: 'old_name', avatarUrl: 'https://example.com/old.png' });
      const updated = await h.repo.updateTelegramProfile(u.telegramId!, { displayName: 'New', telegramUsername: 'new_name', avatarUrl: null });
      assert.equal(updated.id, u.id);
      assert.equal(updated.displayName, 'New');
      assert.equal(updated.telegramUsername, 'new_name');
      assert.equal(updated.avatarUrl, null);
    });

    it('renames a user and keeps the history it is given', async (t) => {
      if (!skipUnlessUp(t)) return;
      const u = await newUser('rename', { displayName: 'Before' });
      const renamed = await h.repo.updateDisplayName(u.id, 'After', 'Before');
      assert.equal(renamed?.displayName, 'After');
      assert.equal(renamed?.prevDisplayNames, 'Before');
      assert.deepEqual(await h.repo.findById(u.id), renamed);
    });

    it('searches part of a display name or a username, ignoring case', async (t) => {
      if (!skipUnlessUp(t)) return;
      const anna = await newUser('search-anna', { displayName: `Annasearch Smit ${prefix}`, telegramUsername: `annasrch_${n}` });
      const jo = await newUser('search-jo', { displayName: `Johannasearch ${prefix}`, telegramUsername: `jo+dv_${n}` });
      const ids = async (q: string) => (await h.repo.search(q)).map((u) => u.id).filter((id) => id === anna.id || id === jo.id).sort((a, b) => a - b);
      const both = [anna.id, jo.id].sort((a, b) => a - b);
      assert.deepEqual(await ids('annasearch'), both, 'Johannasearch contains annasearch too');
      assert.deepEqual(await ids('JOHANNA'), [jo.id], 'ignoring case');
      assert.deepEqual(await ids('NNASEARCH'), both);
      assert.deepEqual(await ids('arch smit'), [anna.id], 'a substring across a space');
      assert.deepEqual(await ids('annasrch_'), [anna.id], 'in the username');
      assert.deepEqual(await ids('jo+dv'), [jo.id], 'punctuation is matched literally');
      assert.deepEqual(await ids('zz-no-such-user-zz'), []);
      assert.deepEqual(await ids('%'), [], '% is not a wildcard');
      assert.deepEqual(await ids('_'), [anna.id, jo.id].sort((a, b) => a - b), '_ matches only a literal underscore (both usernames have one)');
      assert.deepEqual(await ids('annasrc_'), [], '_ is not "any character"');
      const one = (await h.repo.search('annasearch smit')).find((u) => u.id === anna.id);
      assert.deepEqual(Object.keys(one!).sort(), ['avatarUrl', 'blockReason', 'displayName', 'id', 'telegramId', 'telegramUsername']);
    });

    it('does not fail on search text that looks like query syntax', async (t) => {
      if (!skipUnlessUp(t)) return;
      for (const q of ['+', 'a(b', '"', '*', 'name:x', '\\']) await h.repo.search(q);
    });

    it('blocks and unblocks, remembering who blocked', async (t) => {
      if (!skipUnlessUp(t)) return;
      const admin = await newUser('block-admin');
      const other = await newUser('block-other');
      const u = await newUser('block-target');
      const blocked = await h.repo.block(u.id, 'Spam', admin.id);
      assert.equal(blocked?.blockReason, 'Spam');
      assert.equal(blocked?.blockedById, admin.id);
      const reblocked = await h.repo.block(u.id, 'Still spam', other.id);
      assert.equal(reblocked?.blockedById, other.id, 'blocking again replaces who blocked');
      const unblocked = await h.repo.unblock(u.id);
      assert.equal(unblocked?.blockReason, null);
      assert.equal(unblocked?.blockedById, null);
    });

    it('sets a player level with who set it and when, and lists it', async (t) => {
      if (!skipUnlessUp(t)) return;
      const tc = await newUser('level-tc', { displayName: 'TC Member' });
      const admin = await newUser('level-admin', { displayName: 'Global Admin' });
      const u = await newUser('level-player');
      const at = new Date('2026-12-09T18:00:00.123Z');
      assert.equal(await h.repo.setPlayerLevel(u.id, 'intermediate', tc.id, at), true);
      let row = await h.repo.findWithPlayerLevel(u.id);
      assert.deepEqual([row?.playerLevel, row?.playerLevelSetById, row?.setterDisplayName], ['intermediate', tc.id, 'TC Member']);
      assert.equal((await h.repo.findById(u.id))?.playerLevelSetAt?.getTime(), at.getTime());
      assert.equal(await h.repo.setPlayerLevel(u.id, 'advanced', admin.id, new Date()), true);
      row = await h.repo.findWithPlayerLevel(u.id);
      assert.deepEqual([row?.playerLevel, row?.playerLevelSetById, row?.setterDisplayName], ['advanced', admin.id, 'Global Admin']);
      assert.equal(await h.repo.setPlayerLevel(2_000_000_000, 'beginner', admin.id, new Date()), false);
      const listed = (await h.repo.listWithPlayerLevels()).find((r) => r.id === u.id);
      assert.deepEqual(listed, row);
      const unassigned = (await h.repo.listWithPlayerLevels()).find((r) => r.id === tc.id);
      assert.deepEqual([unassigned?.playerLevel, unassigned?.setterDisplayName], [null, null]);
    });
  });
}
