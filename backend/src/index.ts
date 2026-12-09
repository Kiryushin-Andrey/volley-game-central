/// <reference path="./types/express.d.ts" />
import 'dotenv/config';
import { closeDriver } from './neo4j/driver';
import { ensureSchema } from './neo4j/schema';
import { storage } from './repositories';
import express from 'express';
import cors from 'cors';
import userRoutes from './routes/users';
import bunqRoutes from './routes/bunqConfig';
import gameRoutes from './routes/games';
import gamesAdminRoutes from './routes/gamesAdmin';
import usersAdminRoutes from './routes/usersAdmin';
import gameAdministratorsRoutes from './routes/gameAdministrators';
import gameAdministratorsMeRoutes from './routes/gameAdministratorsMe';
import priorityPlayersRoutes from './routes/priorityPlayers';
import playerLevelsRoutes from './routes/playerLevels';
import authRoutes from './routes/auth';
import webhookRoutes from './routes/webhooks';
import { launchBot } from './services/telegramService';
import cookieParser from 'cookie-parser';
import { authMiddleware } from './middleware/auth';
import { adminAuthMiddleware } from './middleware/adminAuth';
import { adminOrTcAuthMiddleware } from './middleware/adminOrTcAuth';
import { adminOrAssignedAdminMiddleware } from './middleware/adminOrAssignedAdmin';
import { BUILD_TIMESTAMP } from './buildInfo.generated';

// Initialize Express app
const app = express();
const corsOrigins = [
  'http://127.0.0.1',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
];
if (process.env.MINI_APP_URL) {
  corsOrigins.push(process.env.MINI_APP_URL);
}

app.use(cors({
  origin: corsOrigins,
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());


// Public routes
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/build-info', (_req, res) => {
  res.status(200).json({ buildTimestamp: BUILD_TIMESTAMP });
});

// Public webhooks (no auth)
app.use('/webhooks', webhookRoutes);

// Public auth routes
app.use('/auth', authRoutes);

// Protected routes - accept Telegram WebApp auth or JWT cookie (phone auth)
app.use('/games', authMiddleware, gameRoutes);
app.use('/users', authMiddleware, userRoutes);
app.use('/users/me/bunq', authMiddleware, adminOrAssignedAdminMiddleware, bunqRoutes);

app.use('/games/admin', authMiddleware, adminOrAssignedAdminMiddleware, gamesAdminRoutes);
app.use('/users/admin', authMiddleware, adminOrAssignedAdminMiddleware, usersAdminRoutes);
app.use('/users/admin/id/:collectorUserId/bunq', authMiddleware, adminAuthMiddleware, bunqRoutes);
app.use('/game-administrators/me', authMiddleware, gameAdministratorsMeRoutes);
app.use('/game-administrators', authMiddleware, adminAuthMiddleware, gameAdministratorsRoutes);
app.use('/priority-players', authMiddleware, priorityPlayersRoutes);
app.use('/player-levels', authMiddleware, adminOrTcAuthMiddleware, playerLevelsRoutes);

// Start the server
const PORT = process.env.PORT || 3000;
const MINI_APP_URL = process.env.MINI_APP_URL || 'http://localhost:3001';

// On Neo4j, make sure the constraints and indexes exist before serving (idempotent; learn/PLAN.md, step 5).
if (storage === 'neo4j') {
  ensureSchema().catch((err) => {
    console.error('Could not apply the Neo4j schema:', err);
    process.exit(1);
  });
}

// Start Express server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// Start Telegram bot explicitly (not on telegramService import)
launchBot();

// Handle shutdown - bot shutdown is handled in telegramService.ts.
// Close the Neo4j driver first (a no-op unless something used Neo4j), so open sessions finish cleanly.
function shutdown() {
  closeDriver()
    .catch((err) => console.error('Error closing the Neo4j driver:', err))
    .finally(() => process.exit());
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

