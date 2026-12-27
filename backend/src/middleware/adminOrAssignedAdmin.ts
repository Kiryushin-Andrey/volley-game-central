import { Request, Response, NextFunction } from 'express';
import { db } from '../db';
import { gameAdministrators, games } from '../db/schema';
import { eq, and } from 'drizzle-orm';

/**
 * Middleware to check if the authenticated user is either:
 * 1. A global admin (isAdmin === true), OR
 * 2. An assigned administrator (has at least one game_administrators assignment)
 *
 * This middleware should be used after the authMiddleware.
 */
export const adminOrAssignedAdminMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (req.user.isAdmin) {
    return next();
  }

  const assignments = await db
    .select()
    .from(gameAdministrators)
    .where(eq(gameAdministrators.userId, req.user.id))
    .limit(1);

  if (assignments.length === 0) {
    return res.status(403).json({ error: 'Admin or assigned administrator access required' });
  }

  next();
};

/** True if the user administers the given roster. */
export async function isUserAssignedToRoster(
  userId: number,
  rosterId: number
): Promise<boolean> {
  const assignments = await db
    .select()
    .from(gameAdministrators)
    .where(
      and(
        eq(gameAdministrators.userId, userId),
        eq(gameAdministrators.rosterId, rosterId),
      )
    )
    .limit(1);

  return assignments.length > 0;
}

/**
 * True if the user administers the roster linked to a game by gameId.
 * Unlinked games are global-admin only.
 */
export async function isUserAssignedToGameById(
  userId: number,
  gameId: number
): Promise<boolean> {
  const gameResults = await db
    .select({ rosterId: games.rosterId })
    .from(games)
    .where(eq(games.id, gameId))
    .limit(1);

  if (gameResults.length === 0 || gameResults[0].rosterId == null) {
    return false;
  }

  return isUserAssignedToRoster(userId, gameResults[0].rosterId);
}
