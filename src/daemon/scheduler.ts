// src/daemon/scheduler.ts
import cron from 'node-cron';

export function registerCronJobs(daily: () => Promise<void>, weekly: () => Promise<void>): void {
  cron.schedule('30 15 * * 1-5', () => daily().catch(e => console.error(e)));
  cron.schedule('0 6 * * 6', () => weekly().catch(e => console.error(e)));
  console.log('[scheduler] Registered: 15:30 Mon-Fri + 06:00 Sat');
}
