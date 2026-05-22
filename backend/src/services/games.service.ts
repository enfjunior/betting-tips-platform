import axios from 'axios';
import { query } from '@/database/connection';
import { cacheSet } from '@/utils/redis';
import { logger } from '@/utils/logger';

interface SofaScoreGame {
  id: number;
  slug: string;
  tournament: { id: number; name: string };
  homeTeam: { name: string };
  awayTeam: { name: string };
  status: {
    code: number;
    description: string;
  };
  homeScore?: {
    current: number;
  };
  awayScore?: {
    current: number;
  };
  startTimestamp: number;
}

const SOFASCORE_API = process.env.SOFASCORE_API_URL || 'https://api.sofascore.com/api/v1';

export async function fetchDailyGames(): Promise<void> {
  try {
    logger.info('Fetching daily games from SofaScore...');

    // Get sports list
    const sportsResult = await query('SELECT id, name FROM sports');
    const sports = sportsResult.rows;

    for (const sport of sports) {
      const sportId = sport.id;
      let sportSlug = sport.name.toLowerCase();

      // Map sport names to SofaScore slugs
      const sportMap: Record<string, string> = {
        football: 'football',
        basketball: 'basketball',
        tennis: 'tennis',
        volleyball: 'volleyball',
      };

      sportSlug = sportMap[sportSlug] || sportSlug;

      try {
        // Fetch events from SofaScore
        const response = await axios.get(
          `${SOFASCORE_API}/sport/${sportSlug}/events`,
          {
            params: {
              date: new Date().toISOString().split('T')[0],
            },
          }
        );

        const events = response.data.events || [];

        for (const event of events) {
          const sofaGame = event as SofaScoreGame;

          const existingGame = await query(
            `SELECT id FROM games WHERE sport_id = $1 
             AND home_team = $2 AND away_team = $3 AND start_time = $4`,
            [
              sportId,
              sofaGame.homeTeam.name,
              sofaGame.awayTeam.name,
              new Date(sofaGame.startTimestamp * 1000),
            ]
          );

          if (existingGame.rows.length === 0) {
            // Create new game
            await query(
              `INSERT INTO games (sport_id, home_team, away_team, league, start_time, status)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                sportId,
                sofaGame.homeTeam.name,
                sofaGame.awayTeam.name,
                sofaGame.tournament.name,
                new Date(sofaGame.startTimestamp * 1000),
                'scheduled',
              ]
            );
          } else {
            // Update existing game
            const gameId = existingGame.rows[0].id;
            const statusMap: Record<number, string> = {
              0: 'scheduled',
              1: 'live',
              2: 'finished',
            };

            await query(
              `UPDATE games 
               SET status = $1, home_score = $2, away_score = $3, updated_at = CURRENT_TIMESTAMP
               WHERE id = $4`,
              [
                statusMap[sofaGame.status.code] || 'scheduled',
                sofaGame.homeScore?.current,
                sofaGame.awayScore?.current,
                gameId,
              ]
            );
          }
        }

        logger.info(`Updated games for sport: ${sport.name}`);
      } catch (error) {
        logger.error(`Error fetching games for sport ${sport.name}:`, error);
      }
    }

    // Cache the update time
    await cacheSet('last_games_update', new Date().toISOString());
  } catch (error) {
    logger.error('Error fetching daily games:', error);
    throw error;
  }
}