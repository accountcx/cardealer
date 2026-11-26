import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, queryClient } from '@cardealer/database';
import { aiService } from '../ai/ai.service';
import { AutoPostSchedulerService } from '../auto-post-scheduler.service';

describe('AutoPostSchedulerService', () => {
  const originals = {
    settingsFindFirst: db.query.autoPostSettings.findFirst,
    planFindFirst: db.query.contentPlanItems.findFirst,
    catFindFirst: db.query.categories.findFirst,
    userFindFirst: db.query.users.findFirst,
    postFindFirst: db.query.posts.findFirst,
    dbUpdate: db.update,
    dbInsert: db.insert,
    aiGenerate: aiService.generate,
  };

  const createdSchedulers: AutoPostSchedulerService[] = [];

  afterEach(async () => {
    for (const scheduler of createdSchedulers) {
      scheduler.stop();
    }
    createdSchedulers.length = 0;

    db.query.autoPostSettings.findFirst = originals.settingsFindFirst;
    db.query.contentPlanItems.findFirst = originals.planFindFirst;
    db.query.categories.findFirst = originals.catFindFirst;
    db.query.users.findFirst = originals.userFindFirst;
    db.query.posts.findFirst = originals.postFindFirst;
    db.update = originals.dbUpdate;
    db.insert = originals.dbInsert;
    aiService.generate = originals.aiGenerate;
  });

  it('due_poller trả về idle và không gọi AI khi chưa có bài nào tới hạn', async () => {
    const scheduler = new AutoPostSchedulerService();
    createdSchedulers.push(scheduler);

    let aiCalled = false;
    db.query.autoPostSettings.findFirst = (async () => ({
      id: 'default',
      isEnabled: true,
      cronExpression: '30 11 * * 4',
      defaultStatus: 'draft',
      defaultCategoryId: null,
      defaultAuthorId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })) as unknown as typeof originals.settingsFindFirst;

    db.query.contentPlanItems.findFirst = (async () => undefined) as unknown as typeof originals.planFindFirst;
    aiService.generate = (async () => {
      aiCalled = true;
      return {} as never;
    }) as unknown as typeof originals.aiGenerate;

    const result = await scheduler.runAutoPostPipeline('cron', { source: 'due_poller' });
    assert.equal(result.status, 'idle');
    assert.equal(aiCalled, false);
  });

  it('cron_job bỏ qua AI ideation nếu hàng đợi vẫn còn bài viết hẹn lịch tương lai', async () => {
    const scheduler = new AutoPostSchedulerService();
    createdSchedulers.push(scheduler);

    let aiCalled = false;
    let queryCall = 0;

    db.query.autoPostSettings.findFirst = (async () => ({
      id: 'default',
      isEnabled: true,
      cronExpression: '30 11 * * 4',
      defaultStatus: 'draft',
      defaultCategoryId: null,
      defaultAuthorId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })) as unknown as typeof originals.settingsFindFirst;

    db.query.contentPlanItems.findFirst = (async () => {
      queryCall += 1;
      if (queryCall === 1) {
        // Không có bài nào quá hạn
        return undefined;
      }
      // Có bài hẹn lịch trong tương lai
      return {
        id: 'future-1',
        scheduledAt: new Date(Date.now() + 86_400_000),
      } as never;
    }) as unknown as typeof originals.planFindFirst;

    aiService.generate = (async () => {
      aiCalled = true;
      return {} as never;
    }) as unknown as typeof originals.aiGenerate;

    const result = await scheduler.runAutoPostPipeline('cron', { source: 'cron_job' });
    assert.equal(result.status, 'skipped');
    assert.equal(aiCalled, false);
  });

  it('due_poller thực thi bài quá hạn (scheduledAt <= now) và ghi nhận completed', async () => {
    const scheduler = new AutoPostSchedulerService();
    createdSchedulers.push(scheduler);

    const updatedStatuses: string[] = [];
    const insertedTables: unknown[] = [];

    db.query.autoPostSettings.findFirst = (async () => ({
      id: 'default',
      isEnabled: true,
      cronExpression: '30 11 * * 4',
      defaultStatus: 'draft',
      defaultCategoryId: 'cat-1',
      defaultAuthorId: 'user-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    })) as unknown as typeof originals.settingsFindFirst;

    db.query.contentPlanItems.findFirst = (async () => ({
      id: 'plan-overdue-1',
      title: 'Hyundai Santa Fe hay Ford Everest',
      slug: null,
      focusKeyword: 'santa fe hay everest',
      categoryId: 'cat-1',
      targetCar: 'Hyundai Santa Fe',
      angle: '[So sánh xe] So sánh đường dài',
      summary: 'So sánh 2 mẫu SUV 7 chỗ',
      scheduledAt: new Date('2026-11-16T01:00:00.000Z'),
      status: 'pending',
      postId: null,
      errorMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })) as unknown as typeof originals.planFindFirst;

    db.query.posts.findFirst = (async () => undefined) as unknown as typeof originals.postFindFirst;

    db.update = (() => ({
      set: (values: { status?: string }) => {
        if (values.status) updatedStatuses.push(values.status);
        return {
          where: async () => [],
        };
      },
    })) as unknown as typeof originals.dbUpdate;

    db.insert = ((table: unknown) => ({
      values: (vals: unknown) => {
        insertedTables.push({ table, vals });
        return {
          returning: async () => [{ id: 'post-new-1', tieuDe: 'Hyundai Santa Fe hay Ford Everest', slug: 'hyundai-santa-fe-hay-ford-everest', status: 'draft' }],
        };
      },
    })) as unknown as typeof originals.dbInsert;

    aiService.generate = (async () => ({
      fullArticle: {
        title: 'Hyundai Santa Fe hay Ford Everest',
        summary: 'Tóm tắt ngắn gọn',
        focusKeyword: 'santa fe hay everest',
        metaTitle: 'Hyundai Santa Fe hay Ford Everest',
        metaDescription: 'Mô tả meta',
        blocks: [{ type: 'paragraph', content: 'Nội dung chi tiết về xe Hyundai Santa Fe.' }],
      },
    })) as unknown as typeof originals.aiGenerate;

    const result = await scheduler.runAutoPostPipeline('cron', { source: 'due_poller' });
    assert.equal(result.postId, 'post-new-1');
    assert.equal(result.status, 'draft');
    assert.deepEqual(updatedStatuses, ['processing', 'completed']);
    assert.equal(insertedTables.length, 2); // 1 post + 1 autoPostLogs
  });

  it('init({ retryOnFailure: true }) tự đặt lịch retry khi DB lỗi và dọn sạch timer khi stop()', async () => {
    const scheduler = new AutoPostSchedulerService();
    createdSchedulers.push(scheduler);

    db.query.autoPostSettings.findFirst = (async () => {
      throw new Error('DB cold start timeout');
    }) as unknown as typeof originals.settingsFindFirst;

    await scheduler.init({ retryOnFailure: true });
    scheduler.stop();
    await queryClient.end({ timeout: 1 }).catch(() => {});
  });
});
