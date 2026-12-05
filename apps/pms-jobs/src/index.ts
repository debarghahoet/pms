// pms-jobs: one every-minute Cron with no routes (07 §7.7, AZ-24). The dispatcher arrives in WI-LL-16.
import { log } from '@pms/platform/log';

interface Bindings {
  DB: D1Database;
  ENVIRONMENT: string;
  MAIL_MODE: 'send' | 'capture';
}

export default {
  scheduled(controller) {
    log.info('jobs.tick', { cron: controller.cron });
  },
} satisfies ExportedHandler<Bindings>;
