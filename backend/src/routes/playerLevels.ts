import { Router } from 'express';
import { userRepository, type PlayerLevelUser } from '../repositories';
import { compareUsersForPlayerLevelsList, parsePlayerLevel } from '../domain/playerLevel';

const router = Router();

function toAdminUserRow(row: PlayerLevelUser) {
  const level = row.playerLevel ? parsePlayerLevel(row.playerLevel) : null;
  const playerLevelSetBy =
    level && row.playerLevelSetById && row.setterDisplayName
      ? { displayName: row.setterDisplayName }
      : null;
  return {
    id: row.id,
    displayName: row.displayName,
    telegramUsername: row.telegramUsername,
    telegramId: row.telegramId ?? '',
    avatarUrl: row.avatarUrl,
    blockReason: row.blockReason,
    phoneNumber: row.phoneNumber,
    playerLevel: level,
    playerLevelSetBy,
  };
}

router.get('/users', async (_req, res) => {
  try {
    const rows = await userRepository.listWithPlayerLevels();

    const mapped = rows.map(toAdminUserRow);
    mapped.sort(compareUsersForPlayerLevelsList);
    res.json(mapped);
  } catch (error) {
    console.error('Error listing users for player levels:', error);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

router.get('/users/:userId', async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10);
    if (Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid userId' });
    }

    const row = await userRepository.findWithPlayerLevel(userId);
    if (!row) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(toAdminUserRow(row));
  } catch (error) {
    console.error('Error fetching user for player levels:', error);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

router.patch('/users/:userId', async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userId = parseInt(req.params.userId, 10);
    if (Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid userId' });
    }

    const { playerLevel: rawLevel } = req.body as { playerLevel?: unknown };
    if (rawLevel === null || rawLevel === undefined || rawLevel === '') {
      return res.status(400).json({ error: 'playerLevel is required and cannot be cleared' });
    }

    const playerLevel = parsePlayerLevel(rawLevel);
    if (!playerLevel) {
      return res.status(400).json({ error: 'Invalid playerLevel' });
    }

    const updated = await userRepository.setPlayerLevel(userId, playerLevel, req.user.id, new Date());
    if (!updated) {
      return res.status(404).json({ error: 'User not found' });
    }

    const row = await userRepository.findWithPlayerLevel(userId);
    if (!row) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(toAdminUserRow(row));
  } catch (error) {
    console.error('Error updating player level:', error);
    res.status(500).json({ error: 'Failed to update player level' });
  }
});

export default router;
