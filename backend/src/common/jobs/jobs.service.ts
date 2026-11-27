import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { BUSINESS_TIMEZONE } from '../time';

export type JobHandler = (data: Record<string, unknown>) => Promise<void>;

const QUEUE = 'mini-erp';

/**
 * Job nền (Overview 5.8). Có REDIS_URL → BullMQ (retry + backoff, lịch cron).
 * Không có REDIS_URL (dev không cài Redis, e2e test) → chạy handler ngay khi enqueue
 * — vẫn sau commit vì caller chỉ enqueue sau khi transaction xong.
 *
 * Quy tắc: chỉ enqueue SAU khi transaction commit; payload chỉ chứa id; handler idempotent.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private readonly crons: { name: string; pattern: string }[] = [];
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly config: ConfigService) {}

  get usesRedis(): boolean {
    return !!this.config.get<string>('REDIS_URL');
  }

  /** Module đăng ký handler trong onModuleInit. */
  register(name: string, handler: JobHandler): void {
    this.handlers.set(name, handler);
  }

  /** Lịch chạy định kỳ (cron theo múi giờ doanh nghiệp). Chỉ có hiệu lực khi dùng Redis. */
  schedule(name: string, pattern: string): void {
    this.crons.push({ name, pattern });
  }

  async enqueue(
    name: string,
    data: Record<string, unknown> = {},
  ): Promise<void> {
    if (!this.handlers.has(name)) throw new Error(`Job chưa đăng ký: ${name}`);
    if (this.queue) {
      await this.queue.add(name, data, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      });
      return;
    }
    await this.runInline(name, data);
  }

  async onApplicationBootstrap(): Promise<void> {
    const url = this.config.get<string>('REDIS_URL');
    if (!url) {
      this.logger.warn(
        'Không có REDIS_URL — job chạy ngay (inline), không có lịch cron',
      );
      return;
    }
    const connection = { url, maxRetriesPerRequest: null };
    this.queue = new Queue(QUEUE, { connection });
    this.worker = new Worker(
      QUEUE,
      async (job) => {
        const handler = this.handlers.get(job.name);
        if (!handler) throw new Error(`Không có handler cho job ${job.name}`);
        await handler(job.data as Record<string, unknown>);
      },
      { connection, concurrency: 5 },
    );
    this.worker.on('failed', (job, err) =>
      this.logger.error(
        `Job ${job?.name} (${job?.id}) lỗi lần ${job?.attemptsMade}: ${err.message}`,
      ),
    );
    for (const c of this.crons) {
      await this.queue.upsertJobScheduler(
        c.name,
        { pattern: c.pattern, tz: BUSINESS_TIMEZONE },
        { name: c.name },
      );
    }
    this.logger.log(
      `BullMQ sẵn sàng (${this.handlers.size} handler, ${this.crons.length} lịch)`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  private async runInline(
    name: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.handlers.get(name)!(data);
    } catch (e) {
      // Job nền lỗi không được làm hỏng request chính (giống BullMQ: ghi log, không ném ra).
      this.logger.error(`Job ${name} lỗi: ${(e as Error).message}`);
    }
  }
}
