import { RequestHandler, Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';

export function createNotificationsRouter(
  repo: DataRepository = defaultRepo,
  authMiddleware: RequestHandler = requireAuth
) {
  const router = Router();

  router.get('/', authMiddleware, async (req, res) => {
    try {
      const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 30));
      const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
      const result = await repo.listUserNotifications(req.user!.id, limit, cursor);
      res.json({
        notifications: result.items,
        nextCursor: result.nextCursor,
        unreadCount: result.items.filter((n) => !n.is_read).length,
      });
    } catch (err) {
      console.error('[NotificationsList] Error:', err);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  router.patch('/:id/read', authMiddleware, async (req, res) => {
    try {
      const updated = await repo.markNotificationRead(String(req.params.id), req.user!.id);
      if (!updated) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      res.json({ notification: updated });
    } catch (err) {
      console.error('[MarkRead] Error:', err);
      res.status(500).json({ error: 'Failed to mark notification as read.' });
    }
  });

  router.post('/read-all', authMiddleware, async (req, res) => {
    try {
      await repo.markAllNotificationsRead(req.user!.id);
      res.json({ success: true });
    } catch (err) {
      console.error('[ReadAll] Error:', err);
      res.status(500).json({ error: 'Failed to mark all notifications as read.' });
    }
  });

  return router;
}
