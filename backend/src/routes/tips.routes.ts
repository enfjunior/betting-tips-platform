import { Router, Request, Response } from 'express';
import { query } from '@/database/connection';
import { authMiddleware, optionalAuthMiddleware } from '@/middleware/auth';
import { ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { logger } from '@/utils/logger';
import { io } from '@/index';

const router = Router();

interface CreateTipRequest {
  game_id: number;
  prediction: string;
  odds?: number;
  description?: string;
  confidence_level?: string;
}

// Create tip
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { game_id, prediction, odds, description, confidence_level } =
      req.body as CreateTipRequest;
    const userId = req.user?.id;

    if (!userId) {
      throw new ValidationError('User not authenticated');
    }

    if (!game_id || !prediction) {
      throw new ValidationError('Missing required fields: game_id, prediction');
    }

    // Verify game exists
    const gameResult = await query(
      'SELECT id, sport_id FROM games WHERE id = $1',
      [game_id]
    );

    if (gameResult.rows.length === 0) {
      throw new NotFoundError('Game not found');
    }

    const game = gameResult.rows[0];

    // Create tip
    const result = await query(
      `INSERT INTO tips (user_id, game_id, prediction, odds, description, confidence_level)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, game_id, prediction, odds, description, confidence_level]
    );

    const tip = result.rows[0];

    // Emit real-time event
    io.to(`tips_${game.sport_id}`).emit('new_tip', tip);

    res.status(201).json({
      tip,
      message: 'Tip created successfully',
    });
  } catch (error) {
    logger.error('Create tip error:', error);
    if (error instanceof ValidationError || error instanceof NotFoundError) {
      res.status(error instanceof ValidationError ? 400 : 404).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Get tips with filters
router.get('/', optionalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const {
      game_id,
      user_id,
      sport_id,
      page = 1,
      limit = 20,
      sort = 'created_at',
      order = 'DESC',
    } = req.query;

    let sql = `
      SELECT t.*, u.username, u.avatar_url, 
             (SELECT COUNT(*) FROM tip_likes WHERE tip_id = t.id) as likes_count,
             (SELECT COUNT(*) FROM tip_comments WHERE tip_id = t.id) as comments_count
      FROM tips t
      JOIN users u ON t.user_id = u.id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (game_id) {
      params.push(game_id);
      sql += ` AND t.game_id = $${params.length}`;
    }

    if (user_id) {
      params.push(user_id);
      sql += ` AND t.user_id = $${params.length}`;
    }

    if (sport_id) {
      params.push(sport_id);
      sql += ` AND t.game_id IN (SELECT id FROM games WHERE sport_id = $${params.length})`;
    }

    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 20));
    const offset = (pageNum - 1) * limitNum;

    params.push(limitNum);
    params.push(offset);

    sql += ` ORDER BY t.${sort} ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const result = await query(sql, params);

    // Get total count
    const countResult = await query('SELECT COUNT(*) as count FROM tips t WHERE 1=1');
    const total = countResult.rows[0].count;

    res.json({
      data: result.rows,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    logger.error('Get tips error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single tip
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const result = await query(
      `SELECT t.*, u.username, u.avatar_url,
              (SELECT COUNT(*) FROM tip_likes WHERE tip_id = t.id) as likes_count,
              (SELECT COUNT(*) FROM tip_comments WHERE tip_id = t.id) as comments_count
       FROM tips t
       JOIN users u ON t.user_id = u.id
       WHERE t.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('Tip not found');
    }

    res.json(result.rows[0]);
  } catch (error) {
    logger.error('Get tip error:', error);
    if (error instanceof NotFoundError) {
      res.status(404).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

// Like tip
router.post('/:id/like', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      throw new ValidationError('User not authenticated');
    }

    // Check if tip exists
    const tipResult = await query('SELECT id FROM tips WHERE id = $1', [id]);

    if (tipResult.rows.length === 0) {
      throw new NotFoundError('Tip not found');
    }

    // Add like
    await query(
      'INSERT INTO tip_likes (tip_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [id, userId]
    );

    res.json({ message: 'Tip liked successfully' });
  } catch (error) {
    logger.error('Like tip error:', error);
    if (error instanceof ValidationError || error instanceof NotFoundError) {
      res.status(error instanceof ValidationError ? 400 : 404).json({ error: error.message });
    } else {
      res.status(500).json({ error: 'Internal server error' });
    }
  }
});

export default router;