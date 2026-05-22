import { Router, Request, Response } from 'express';
import { query } from '@/database/connection';
import { logger } from '@/utils/logger';

const router = Router();

// Get games
router.get('/', async (req: Request, res: Response) => {
  try {
    const { sport_id, status, date } = req.query;

    let sql = 'SELECT * FROM games WHERE 1=1';
    const params: any[] = [];

    if (sport_id) {
      params.push(sport_id);
      sql += ` AND sport_id = $${params.length}`;
    }

    if (status) {
      params.push(status);
      sql += ` AND status = $${params.length}`;
    }

    if (date) {
      params.push(date);
      sql += ` AND DATE(start_time) = $${params.length}`;
    }

    sql += ' ORDER BY start_time ASC';

    const result = await query(sql, params);

    res.json({
      data: result.rows,
      count: result.rowCount,
    });
  } catch (error) {
    logger.error('Get games error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get sports
router.get('/sports/list', async (req: Request, res: Response) => {
  try {
    const result = await query('SELECT * FROM sports ORDER BY name ASC');

    res.json({
      data: result.rows,
      count: result.rowCount,
    });
  } catch (error) {
    logger.error('Get sports error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get today's games
router.get('/today', async (req: Request, res: Response) => {
  try {
    const result = await query(
      `SELECT g.*, s.name as sport_name
       FROM games g
       JOIN sports s ON g.sport_id = s.id
       WHERE DATE(g.start_time) = CURRENT_DATE
       ORDER BY g.start_time ASC`
    );

    res.json({
      data: result.rows,
      count: result.rowCount,
    });
  } catch (error) {
    logger.error('Get today games error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;