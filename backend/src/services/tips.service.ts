import { query } from '@/database/connection';
import { logger } from '@/utils/logger';

export async function updateTipsResults(): Promise<void> {
  try {
    logger.info('Updating tips results...');

    // Get all pending tips with finished games
    const result = await query(
      `SELECT t.id, t.game_id, t.prediction, g.home_score, g.away_score
       FROM tips t
       JOIN games g ON t.game_id = g.id
       WHERE t.status = 'pending' AND g.status = 'finished'`
    );

    const tips = result.rows;

    for (const tip of tips) {
      let tipResult = 'lost';

      // Prediction logic
      if (tip.prediction === '1' && tip.home_score > tip.away_score) {
        tipResult = 'won';
      } else if (tip.prediction === '2' && tip.away_score > tip.home_score) {
        tipResult = 'won';
      } else if (tip.prediction === 'X' && tip.home_score === tip.away_score) {
        tipResult = 'won';
      }

      await query(
        'UPDATE tips SET status = $1, result = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
        ['completed', tipResult, tip.id]
      );
    }

    logger.info(`Updated results for ${tips.length} tips`);
  } catch (error) {
    logger.error('Error updating tips results:', error);
    throw error;
  }
}

export async function getTipsByUser(userId: number): Promise<any[]> {
  try {
    const result = await query(
      `SELECT t.* FROM tips t
       WHERE t.user_id = $1
       ORDER BY t.created_at DESC`,
      [userId]
    );

    return result.rows;
  } catch (error) {
    logger.error('Error getting tips by user:', error);
    throw error;
  }
}

export async function getUserStats(userId: number): Promise<any> {
  try {
    const result = await query(
      `SELECT * FROM user_stats WHERE user_id = $1`,
      [userId]
    );

    return result.rows[0] || null;
  } catch (error) {
    logger.error('Error getting user stats:', error);
    throw error;
  }
}