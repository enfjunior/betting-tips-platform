import { Router, Request, Response } from 'express';
import { query } from '@/database/connection';
import { NotFoundError } from '@/middleware/errorHandler';
import { logger } from '@/utils/logger';

const router = Router();

// Get user profile
router.get('/:userId', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;

    const result = await query(
      `SELECT u.id, u.username, u.email, u.avatar_url, u.bio, u.created_at,
              COALESCE(s.total_tips, 0) as total_tips,
              COALESCE(s.successful_tips, 0) as successful_tips,
              COALESCE(s.win_rate, 0) as win_rate,
              COALESCE(s.total_followers, 0) as followers_count
       FROM users u
       LEFT JOIN user_stats s ON u.id = s.user_id
       WHERE u.id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('User not found');
    }

    res.json(result.rows[0]);
  } catch (error) {
    logger.error('Get user error:', error);
    if (error instanceof NotFoundError) {
      res.status(404).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Get user tips
router.get('/:userId/tips', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit as string) || 10));
    const offset = (pageNum - 1) * limitNum;

    const result = await query(
      `SELECT t.* FROM tips t
       WHERE t.user_id = $1
       ORDER BY t.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limitNum, offset]
    );

    const countResult = await query('SELECT COUNT(*) as count FROM tips WHERE user_id = $1', [
      userId,
    ]);

    res.json({
      data: result.rows,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: countResult.rows[0].count,
        totalPages: Math.ceil(countResult.rows[0].count / limitNum),
      },
    });
  } catch (error) {
    logger.error('Get user tips error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Follow user
router.post('/:userId/follow', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const followerId = req.user?.id;

    if (!followerId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    if (parseInt(userId) === followerId) {
      res.status(400).json({ error: 'Cannot follow yourself' });
      return;
    }

    await query(
      'INSERT INTO followers (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [followerId, userId]
    );

    res.json({ message: 'User followed successfully' });
  } catch (error) {
    logger.error('Follow user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Unfollow user
router.post('/:userId/unfollow', async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const followerId = req.user?.id;

    if (!followerId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    await query('DELETE FROM followers WHERE follower_id = $1 AND following_id = $2', [
      followerId,
      userId,
    ]);

    res.json({ message: 'User unfollowed successfully' });
  } catch (error) {
    logger.error('Unfollow user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;