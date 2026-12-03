import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { DataSource, IsNull, LessThanOrEqual, MoreThan, Or } from 'typeorm';

import { TaskStatus } from '../../../database/enums/database.enums';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { WorkspacesService } from '../../workspaces/services/workspaces.service';
import { Task } from '../entities/task.entity';
import { TaskStatusHistory } from '../entities/task-status-history.entity';
import { TaskAnalyticsService } from '../services/task-analytics.service';
import { TaskAnalyticsController } from './task-analytics.controller';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

describe('Task analytics endpoint', () => {
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const asOf = '2026-03-09T06:00:00.000Z';
  const path = `/workspaces/${workspaceId}/analytics`;
  const workspaces = { findOneForUser: jest.fn() };
  const tasks = { find: jest.fn() };
  const history = {
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getMany: jest.fn(),
  };
  const manager = {
    getRepository: jest.fn((entity: typeof Task | typeof TaskStatusHistory) =>
      entity === Task ? tasks : { createQueryBuilder: () => history },
    ),
  };
  const dataSource = {
    transaction: jest.fn((load: (db: typeof manager) => Promise<unknown>) =>
      load(manager),
    ),
  };
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TaskAnalyticsController],
      providers: [
        TaskAnalyticsService,
        { provide: WorkspacesService, useValue: workspaces },
        { provide: DataSource, useValue: dataSource },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context
            .switchToHttp()
            .getRequest<{ user: { id: string } }>();
          req.user = { id: userId };
          return true;
        },
      })
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    server = app.getHttpServer() as Server;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    workspaces.findOneForUser.mockResolvedValue({
      reportingTimeZone: 'America/New_York',
    });
    tasks.find.mockResolvedValue([]);
    history.getMany.mockResolvedValue([]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('scopes both queries to the workspace and builds the report at the requested time', async () => {
    tasks.find.mockResolvedValue([
      {
        id: 'task-1',
        taskNumber: 1,
        title: 'Write tests',
        status: TaskStatus.IN_PROGRESS,
        createdAt: new Date('2026-03-07T00:00:00Z'),
        deletedAt: null,
        completedAt: null,
        cancelledAt: null,
      },
    ]);
    history.getMany.mockResolvedValue([
      {
        taskId: 'task-1',
        fromStatus: TaskStatus.BACKLOG,
        toStatus: TaskStatus.IN_PROGRESS,
        changedAt: new Date('2026-03-09T04:00:00Z'),
      },
    ]);

    const response = await request(server)
      .get(path)
      .query({ days: '7', day: '2026-03-08', asOf })
      .expect(200);

    expect(workspaces.findOneForUser).toHaveBeenCalledWith(workspaceId, userId);
    expect(tasks.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workspaceId,
          createdAt: LessThanOrEqual(new Date(asOf)),
          deletedAt: Or(IsNull(), MoreThan(new Date('2026-03-03T05:00:00Z'))),
        },
      }),
    );
    expect(history.where).toHaveBeenCalledWith(
      'task.workspaceId = :workspaceId',
      { workspaceId },
    );
    expect(response.body).toMatchObject({
      timeZone: 'America/New_York',
      asOf,
      flowDay: '2026-03-08',
      flowTasks: [{ id: 'task-1', status: TaskStatus.BACKLOG }],
      durations: [{ id: 'task-1', progressMs: 7_200_000, reviewMs: 0 }],
    });
  });

  it('rejects invalid periods before querying workspace data', async () => {
    await request(server).get(path).query({ days: '8' }).expect(400);
    expect(workspaces.findOneForUser).not.toHaveBeenCalled();
  });

  it('rejects a drill-down day outside the report period', async () => {
    await request(server)
      .get(path)
      .query({ days: '7', day: '2026-03-02', asOf })
      .expect(400);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('rejects nonmembers before reading tasks or history', async () => {
    workspaces.findOneForUser.mockRejectedValueOnce(new ForbiddenException());
    await request(server).get(path).expect(403);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });
});
