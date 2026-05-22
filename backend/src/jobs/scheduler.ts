import Bull from 'bull';
import { getRedisClient } from '@/utils/redis';
import { fetchDailyGames } from '@/services/games.service';
import { updateTipsResults } from '@/services/tips.service';
import { logger } from '@/utils/logger';

let gamesQueue: Bull.Queue;
let resultsQueue: Bull.Queue;

export async function initializeScheduler(): Promise<void> {
  try {
    const redisClient = getRedisClient();

    // Create job queues
    gamesQueue = new Bull('update-games', {
      redis: {
        host: process.env.REDIS_HOST || 'redis',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
    });

    resultsQueue = new Bull('update-results', {
      redis: {
        host: process.env.REDIS_HOST || 'redis',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
    });

    // Process update games job
    gamesQueue.process(async () => {
      try {
        logger.info('Processing daily games update...');
        await fetchDailyGames();
        logger.info('✅ Daily games updated successfully');
      } catch (error) {
        logger.error('Error updating games:', error);
        throw error;
      }
    });

    // Process update results job
    resultsQueue.process(async () => {
      try {
        logger.info('Processing tips results update...');
        await updateTipsResults();
        logger.info('✅ Tips results updated successfully');
      } catch (error) {
        logger.error('Error updating results:', error);
        throw error;
      }
    });

    // Schedule jobs
    // Update games daily at 10:00 AM
    await gamesQueue.add({}, { repeat: { cron: '0 10 * * *' } });

    // Update results every 6 hours
    await resultsQueue.add({}, { repeat: { cron: '0 */6 * * *' } });

    // Run immediately on startup
    await gamesQueue.add({}, { priority: 10 });

    logger.info('✅ Job scheduler initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize scheduler:', error);
    throw error;
  }
}

export function getGamesQueue(): Bull.Queue {
  return gamesQueue;
}

export function getResultsQueue(): Bull.Queue {
  return resultsQueue;
}