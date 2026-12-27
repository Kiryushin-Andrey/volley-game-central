import { Router } from 'express';
import { db } from '../db';
import { gameAdministrators } from '../db/schema';
import { eq } from 'drizzle-orm';

const router = Router();

// Current user's roster administrator assignments (authenticated users only).
router.get('/', async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const assignments = await db
      .select({
        id: gameAdministrators.id,
        rosterId: gameAdministrators.rosterId,
        userId: gameAdministrators.userId,
        createdAt: gameAdministrators.createdAt,
      })
      .from(gameAdministrators)
      .where(eq(gameAdministrators.userId, req.user.id));

    res.json(assignments);
  } catch (error) {
    console.error('Error fetching user administrator assignments:', error);
    res.status(500).json({ error: 'Failed to fetch administrator assignments' });
  }
});

export default router;
