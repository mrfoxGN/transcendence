import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

// These unit tests do not start Nest or connect to MySQL.
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

// Keep the real cross-domain services outside this unit test.
jest.mock('../../users/services/users.service', () => ({
  UsersService: class UsersService {},
}));
jest.mock('../../workspaces/services/workspaces.service', () => ({
  WorkspacesService: class WorkspacesService {},
}));

import {
  TaskPriority,
  TaskStatus,
  UserStatus,
} from '../../../database/enums/database.enums';
import type { UsersService } from '../../users/services/users.service';
import type { WorkspacesService } from '../../workspaces/services/workspaces.service';
import { Workspace } from '../../workspaces/entities/workspace.entity';
import { WorkspaceKanbanSetting } from '../../workspaces/entities/workspace-kanban-setting.entity';
import { Task } from '../entities/task.entity';
import { TaskAssignment } from '../entities/task-assignment.entity';
import { TaskComment } from '../entities/task-comment.entity';
import { TaskDependency } from '../entities/task-dependency.entity';
import { TaskStatusHistory } from '../entities/task-status-history.entity';
import { TasksService } from './tasks.service';

const taskId = '11111111-1111-4111-8111-111111111111';
const otherTaskId = '22222222-2222-4222-8222-222222222222';
const thirdTaskId = '33333333-3333-4333-8333-333333333333';
const workspaceId = '44444444-4444-4444-8444-444444444444';
const userId = '55555555-5555-4555-8555-555555555555';
const otherUserId = '66666666-6666-4666-8666-666666666666';
const dependencyId = '77777777-7777-4777-8777-777777777777';
const commentId = '88888888-8888-4888-8888-888888888888';
const date = new Date('2026-10-23T12:00:00.000Z');

function makeTask(overrides: Partial<Task> = {}): Task {
  return Object.assign(new Task(), {
    id: taskId,
    workspaceId,
    creatorId: userId,
    title: 'Build profile',
    description: null,
    acceptanceCriteria: null,
    status: TaskStatus.BACKLOG,
    priority: null,
    position: 0,
    isBlocked: false,
    blockedReason: null,
    blockedAt: null,
    dueAt: null,
    createdAt: date,
    updatedAt: date,
    completedAt: null,
    cancelledAt: null,
    deletedAt: null,
    ...overrides,
  });
}

function makeRepository() {
  return {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn((value: object) => ({ ...value })),
    save: jest.fn((value: object) => Promise.resolve(value)),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    insert: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: jest.fn(),
  };
}

describe('TasksService', () => {
  let service: TasksService;
  let task: Task;
  let tasks: ReturnType<typeof makeRepository>;
  let transactionTasks: ReturnType<typeof makeRepository>;
  let assignments: ReturnType<typeof makeRepository>;
  let comments: ReturnType<typeof makeRepository>;
  let dependencies: ReturnType<typeof makeRepository>;
  let history: ReturnType<typeof makeRepository>;
  let workspaces: {
    findOneForUser: jest.Mock;
    lockAssignmentMemberships: jest.Mock;
    lockWritableWorkspaceForMember: jest.Mock;
    getKanbanSettings: jest.Mock;
  };
  let users: { findById: jest.Mock };
  let activities: { create: jest.Mock };
  let dataSource: { getRepository: jest.Mock; transaction: jest.Mock };
  let query: {
    where: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    setLock: jest.Mock;
    getMany: jest.Mock;
    withDeleted: jest.Mock;
    select: jest.Mock;
    getRawOne: jest.Mock;
  };

  beforeEach(() => {
    task = makeTask();
    tasks = makeRepository();
    transactionTasks = makeRepository();
    assignments = makeRepository();
    comments = makeRepository();
    dependencies = makeRepository();
    history = makeRepository();

    tasks.findOne.mockResolvedValue(task);
    transactionTasks.findOne.mockResolvedValue(task);

    query = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([task]),
      withDeleted: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      getRawOne: jest.fn().mockResolvedValue({ max: null }),
    };
    transactionTasks.createQueryBuilder.mockReturnValue(query);

    workspaces = {
      findOneForUser: jest.fn().mockResolvedValue({ id: workspaceId }),
      lockAssignmentMemberships: jest
        .fn()
        .mockResolvedValue({ ownerId: userId }),
      lockWritableWorkspaceForMember: jest
        .fn()
        .mockResolvedValue({ ownerId: userId }),
      getKanbanSettings: jest.fn().mockResolvedValue({ activeWipLimit: 3 }),
    };
    users = {
      findById: jest
        .fn()
        .mockResolvedValue({ id: otherUserId, status: UserStatus.ACTIVE }),
    };

    activities = {
      create: jest.fn().mockResolvedValue({
        id: 'activity-id',
      }),
    };

    const repositories = new Map<
      abstract new (...args: never[]) => object,
      ReturnType<typeof makeRepository>
    >([
      [Task, transactionTasks],
      [
        Workspace,
        {
          ...makeRepository(),
          findOne: jest
            .fn()
            .mockResolvedValue({ id: workspaceId, ownerId: userId }),
        },
      ],
      [TaskAssignment, assignments],
      [TaskComment, comments],
      [TaskDependency, dependencies],
      [TaskStatusHistory, history],
      [WorkspaceKanbanSetting, makeRepository()],
    ]);
    const manager = {
      query: jest.fn().mockResolvedValue([]),
      getRepository: jest.fn(
        (entity: abstract new (...args: never[]) => object) => {
          const repository = repositories.get(entity);
          if (!repository) {
            throw new Error('Unexpected repository requested by the service');
          }
          return repository;
        },
      ),
    };
    dataSource = {
      getRepository: manager.getRepository,
      // Invoking the callback tests transaction logic, not actual MySQL rollback.
      transaction: jest.fn(
        async (callback: (manager: unknown) => Promise<unknown>) =>
          callback(manager),
      ),
    };

    service = new TasksService(
      tasks as unknown as Repository<Task>,
      workspaces as unknown as WorkspacesService,
      users as unknown as UsersService,
      dataSource as unknown as DataSource,
      activities as never,
    );
  });

  // Run the same access checks against every task-scoped service method.
  const protectedOperations: Array<[string, () => Promise<unknown>]> = [
    ['findById', () => service.findById(taskId, userId)],
    ['update', () => service.update(taskId, userId, { title: 'New title' })],
    [
      'transition',
      () => service.transition(taskId, userId, { toStatus: TaskStatus.READY }),
    ],
    ['remove', () => service.remove(taskId, userId)],
    ['assign', () => service.assign(taskId, userId, { userId: otherUserId })],
    ['getAssignment', () => service.getAssignment(taskId, userId)],
    ['unassign', () => service.unassign(taskId, userId)],
    [
      'addComment',
      () => service.addComment(taskId, userId, { content: 'Hello' }),
    ],
    [
      'updateComment',
      () =>
        service.updateComment(taskId, commentId, userId, { content: 'Edited' }),
    ],
    ['listComments', () => service.listComments(taskId, userId)],
    ['removeComment', () => service.removeComment(taskId, commentId, userId)],
    [
      'addDependency',
      () =>
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
    ],
    ['listDependencies', () => service.listDependencies(taskId, userId)],
    [
      'removeDependency',
      () => service.removeDependency(taskId, userId, dependencyId),
    ],
    [
      'block',
      () => service.block(taskId, userId, { reason: 'Waiting for access' }),
    ],
    ['unblock', () => service.unblock(taskId, userId)],
  ];

  describe('shared access checks', () => {
    it.each(protectedOperations)(
      '%s rejects a missing or deleted task',
      async (_, run) => {
        tasks.findOne.mockResolvedValue(null);
        await expect(run()).rejects.toThrow(NotFoundException);
        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(tasks.update).not.toHaveBeenCalled();
        expect(dependencies.delete).not.toHaveBeenCalled();
      },
    );

    it.each(protectedOperations)(
      '%s rejects a workspace non-member before writing',
      async (_, run) => {
        workspaces.findOneForUser.mockRejectedValue(new ForbiddenException());
        await expect(run()).rejects.toThrow(ForbiddenException);
        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(tasks.update).not.toHaveBeenCalled();
        expect(dependencies.delete).not.toHaveBeenCalled();
      },
    );
  });

  describe('creation and reading', () => {
    it('allocates the next workspace task number without reusing deleted task numbers', async () => {
      query.getRawOne.mockResolvedValue({ max: '17' });

      await service.create(workspaceId, userId, { title: 'Next task' });

      expect(query.withDeleted).toHaveBeenCalledTimes(1);
      expect(query.where).toHaveBeenCalledWith(
        'task.workspaceId = :workspaceId',
        { workspaceId },
      );
      expect(transactionTasks.save).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId, taskNumber: 18 }),
      );
    });

    it('creates a BACKLOG task using the authenticated creator and safe defaults', async () => {
      const result = await service.create(workspaceId, userId, {
        title: '  Build profile  ',
      });
      expect(workspaces.findOneForUser).toHaveBeenCalledWith(
        workspaceId,
        userId,
      );
      expect(transactionTasks.save).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId,
          creatorId: userId,
          title: 'Build profile',
          status: TaskStatus.BACKLOG,
          position: 0,
          isBlocked: false,
          deletedAt: null,
        }),
      );
      expect(result.title).toBe('Build profile');
      expect(result).not.toHaveProperty('deletedAt');

      expect(activities.create).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId,
          actorUserId: userId,
          actionType: 'TASK_CREATED',
          resourceType: 'task',
          resourceId: expect.any(String) as unknown,
          metadata: expect.objectContaining({
            title: 'Build profile',
            status: TaskStatus.BACKLOG,
            priority: null,
          }) as unknown,
        }),
      );
    });

    it('still creates the task when activity creation fails', async () => {
      activities.create.mockRejectedValue(new Error('Activity unavailable'));

      jest
        .spyOn(
          (
            service as unknown as {
              logger: {
                error: (...args: unknown[]) => void;
              };
            }
          ).logger,
          'error',
        )
        .mockImplementation(() => undefined);

      const result = await service.create(workspaceId, userId, {
        title: 'Build profile',
      });

      expect(result.title).toBe('Build profile');
      expect(transactionTasks.save).toHaveBeenCalledTimes(1);
      expect(activities.create).toHaveBeenCalledTimes(1);
    });

    it('rejects a spaces-only task title', async () => {
      await expect(
        service.create(workspaceId, userId, { title: '   ' }),
      ).rejects.toThrow(BadRequestException);
      expect(tasks.save).not.toHaveBeenCalled();
    });

    it('does not create a task for a workspace non-member', async () => {
      workspaces.findOneForUser.mockRejectedValue(new ForbiddenException());
      await expect(
        service.create(workspaceId, userId, { title: 'Task' }),
      ).rejects.toThrow(ForbiddenException);
      expect(tasks.save).not.toHaveBeenCalled();
    });

    it('returns a safe task response after checking workspace access', async () => {
      const result = await service.findById(taskId, userId);
      expect(workspaces.findOneForUser).toHaveBeenCalledWith(
        workspaceId,
        userId,
      );
      expect(result.id).toBe(taskId);
      expect(result).not.toHaveProperty('deletedAt');
    });
  });

  describe('updates and soft deletion', () => {
    it('rejects an empty update', async () => {
      await expect(service.update(taskId, userId, {})).rejects.toThrow(
        'No changes provided',
      );
      expect(transactionTasks.update).not.toHaveBeenCalled();
    });

    it('rejects a spaces-only updated title', async () => {
      await expect(
        service.update(taskId, userId, { title: '   ' }),
      ).rejects.toThrow('Task title is required');
      expect(transactionTasks.update).not.toHaveBeenCalled();
    });

    it('rejects editing the title of a task assigned to another member', async () => {
      workspaces.lockWritableWorkspaceForMember.mockResolvedValue({
        ownerId: otherUserId,
      });
      assignments.findOne.mockResolvedValue({ taskId, userId: otherUserId });

      await expect(
        service.update(taskId, userId, { title: 'Updated', position: 1 }),
      ).rejects.toThrow(ForbiddenException);
      expect(transactionTasks.update).not.toHaveBeenCalled();
    });

    it('lets the assignee edit the task title', async () => {
      workspaces.lockWritableWorkspaceForMember.mockResolvedValue({
        ownerId: otherUserId,
      });
      assignments.findOne.mockResolvedValue({ taskId, userId });

      await service.update(taskId, userId, { title: 'Updated' });

      expect(transactionTasks.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: taskId }),
        expect.objectContaining({ title: 'Updated' }),
      );
    });

    it('trims the title, converts the due date, and preserves omitted fields', async () => {
      const dueAt = '2099-12-01T10:00:00.000Z';
      await service.update(taskId, userId, { title: '  Updated  ', dueAt });
      const changes = (transactionTasks.update.mock.calls as unknown[][])[0][1];
      expect(changes).toEqual({
        title: 'Updated',
        dueAt: new Date(dueAt),
        updatedAt: expect.any(Date) as unknown,
      });
    });

    it('stores a calendar deadline independently of the legacy timestamp', async () => {
      await service.update(taskId, userId, { dueDate: '2099-03-23' });
      expect(transactionTasks.update).toHaveBeenCalledWith(expect.anything() as unknown, {
        dueAt: expect.any(Date) as unknown,
        updatedAt: expect.any(Date) as unknown,
      });
    });

    it('rejects setting a past due date on create or update', async () => {
      await expect(
        service.create(workspaceId, userId, {
          title: 'Past task',
          dueDate: '1990-01-01',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(workspaceId, userId, {
          title: 'Past timestamp task',
          dueAt: '1990-01-01T10:00:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.update(taskId, userId, { dueDate: '1990-01-01' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.update(taskId, userId, { dueAt: '1990-01-01T10:00:00.000Z' }),
      ).rejects.toThrow(BadRequestException);
      expect(transactionTasks.update).not.toHaveBeenCalled();
    });

    it('allows keeping an existing past due date or clearing it', async () => {
      tasks.findOne.mockResolvedValue(
        makeTask({ dueAt: new Date('1990-01-01T23:59:59.999Z') }),
      );
      await service.update(taskId, userId, { dueDate: '1990-01-01' });
      await service.update(taskId, userId, { dueDate: null });
      expect(transactionTasks.update).toHaveBeenCalledTimes(2);
    });

    it('allows nullable task fields to be cleared', async () => {
      await service.update(taskId, userId, {
        description: null,
        acceptanceCriteria: null,
        priority: null,
        dueAt: null,
      });
      expect(transactionTasks.update).toHaveBeenCalledWith(expect.anything() as unknown, {
        description: null,
        acceptanceCriteria: null,
        priority: null,
        dueAt: null,
        updatedAt: expect.any(Date) as unknown,
      });
    });

    it('updates task priority', async () => {
      await service.update(taskId, userId, { priority: TaskPriority.HIGH });
      expect(transactionTasks.update).toHaveBeenCalledWith(
        expect.anything() as unknown,
        expect.objectContaining({ priority: TaskPriority.HIGH }),
      );
    });

    it.each([0, 2])(
      'accepts a position-only update with position %i',
      async (position) => {
        workspaces.lockWritableWorkspaceForMember.mockResolvedValue({
          ownerId: otherUserId,
        });
        assignments.findOne.mockResolvedValue({ taskId, userId: otherUserId });
        tasks.findOne
          .mockResolvedValueOnce(task)
          .mockResolvedValueOnce(makeTask({ position }));
        const result = await service.update(taskId, userId, { position });
        expect(transactionTasks.update).toHaveBeenCalledWith(
          expect.anything() as unknown,
          {
            position,
            updatedAt: expect.any(Date) as unknown,
          },
        );
        expect(result.position).toBe(position);
      },
    );

    it('returns 404 if the task disappears before the update', async () => {
      transactionTasks.update.mockResolvedValue({ affected: 0 });
      await expect(
        service.update(taskId, userId, { title: 'Updated' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns 404 if the task disappears before the response read', async () => {
      tasks.findOne.mockResolvedValueOnce(task).mockResolvedValueOnce(null);
      await expect(
        service.update(taskId, userId, { title: 'Updated' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propagates unexpected database errors', async () => {
      const error = new Error('Database unavailable');
      transactionTasks.update.mockRejectedValue(error);
      await expect(
        service.update(taskId, userId, { title: 'Updated' }),
      ).rejects.toBe(error);
    });

    it('rejects task deletion by a workspace member who is not the owner', async () => {
      workspaces.lockWritableWorkspaceForMember.mockResolvedValue({
        ownerId: otherUserId,
      });

      await expect(service.remove(taskId, userId)).rejects.toThrow(
        ForbiddenException,
      );
      expect(transactionTasks.update).not.toHaveBeenCalled();
      expect(dependencies.delete).not.toHaveBeenCalled();
      expect(activities.create).not.toHaveBeenCalled();
    });

    it('lets the workspace owner soft-delete a task', async () => {
      await service.remove(taskId, userId);
      expect(transactionTasks.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: taskId }),
        {
          deletedAt: expect.any(Date) as unknown,
          updatedAt: expect.any(Date) as unknown,
        },
      );
      expect(transactionTasks.delete).not.toHaveBeenCalled();
    });

    it('returns 404 when a concurrent request already deleted the task', async () => {
      transactionTasks.update.mockResolvedValue({ affected: 0 });
      await expect(service.remove(taskId, userId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('board and WIP', () => {
    it('groups every status and counts blocked active tasks toward WIP', async () => {
      tasks.find.mockResolvedValue([
        makeTask(),
        makeTask({
          id: otherTaskId,
          status: TaskStatus.IN_PROGRESS,
          isBlocked: true,
        }),
        makeTask({ id: thirdTaskId, status: TaskStatus.REVIEW }),
        makeTask({ id: 'done-task', status: TaskStatus.DONE }),
      ]);
      const board = await service.getBoard(workspaceId, userId);
      expect(board.activeWipLimit).toBe(3);
      expect(board.activeCount).toBe(2);
      expect(board.columns.map((column) => column.status)).toEqual(
        Object.values(TaskStatus),
      );
      expect(
        board.columns.find((column) => column.status === TaskStatus.IN_PROGRESS)
          ?.tasks[0].isBlocked,
      ).toBe(true);
      expect(tasks.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            workspaceId,
            deletedAt: expect.anything() as unknown,
          }) as unknown,
          order: { position: 'ASC', createdAt: 'ASC', id: 'ASC' },
        }),
      );
    });

    it('returns all empty columns for an empty workspace', async () => {
      const board = await service.getBoard(workspaceId, userId);
      expect(board.activeCount).toBe(0);
      expect(board.columns.every((column) => column.tasks.length === 0)).toBe(
        true,
      );
    });

    it('does not read tasks when workspace access is rejected', async () => {
      workspaces.getKanbanSettings.mockRejectedValue(new ForbiddenException());
      await expect(service.getBoard(workspaceId, userId)).rejects.toThrow(
        ForbiddenException,
      );
      expect(tasks.find).not.toHaveBeenCalled();
    });
  });

  describe('assigned task permissions', () => {
    const operations: Array<[string, () => Promise<unknown>]> = [
      [
        'transition',
        () =>
          service.transition(taskId, userId, { toStatus: TaskStatus.READY }),
      ],
      [
        'block',
        () => service.block(taskId, userId, { reason: 'Waiting for access' }),
      ],
      ['unblock', () => service.unblock(taskId, userId)],
      [
        'add dependency',
        () =>
          service.addDependency(taskId, userId, {
            dependsOnTaskId: otherTaskId,
          }),
      ],
      [
        'remove dependency',
        () => service.removeDependency(taskId, userId, dependencyId),
      ],
      ['unassign', () => service.unassign(taskId, userId)],
    ];

    it.each(operations)(
      'denies %s by a member who is not the assignee',
      async (_, run) => {
        workspaces.lockWritableWorkspaceForMember.mockResolvedValue({
          ownerId: otherUserId,
        });
        assignments.findOne.mockResolvedValue({ taskId, userId: otherUserId });

        await expect(run()).rejects.toThrow(ForbiddenException);
        expect(transactionTasks.save).not.toHaveBeenCalled();
        expect(transactionTasks.update).not.toHaveBeenCalled();
        expect(dependencies.save).not.toHaveBeenCalled();
        expect(dependencies.delete).not.toHaveBeenCalled();
        expect(assignments.delete).not.toHaveBeenCalled();
      },
    );

    it('lets the assignee release the task', async () => {
      workspaces.lockWritableWorkspaceForMember.mockResolvedValue({
        ownerId: otherUserId,
      });
      assignments.findOne.mockResolvedValue({ taskId, userId });

      await service.unassign(taskId, userId);

      expect(assignments.delete).toHaveBeenCalledWith({ taskId });
    });
  });

  describe('status transitions', () => {
    it('rejects the workspace owner moving a task assigned to someone else', async () => {
      task.status = TaskStatus.TODO;
      assignments.findOne.mockResolvedValue({ taskId, userId: otherUserId });

      await expect(
        service.transition(taskId, userId, { toStatus: TaskStatus.READY }),
      ).rejects.toThrow('Only the assignee can change this task status');
      expect(transactionTasks.save).not.toHaveBeenCalled();
      expect(history.save).not.toHaveBeenCalled();
    });

    it('rejects a task blocked after the initial read and before the write lock', async () => {
      task.status = TaskStatus.TODO;
      query.getMany.mockResolvedValue([{ ...task, isBlocked: true }]);

      await expect(
        service.transition(taskId, userId, { toStatus: TaskStatus.READY }),
      ).rejects.toThrow('Task is blocked');

      expect(query.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(transactionTasks.save).not.toHaveBeenCalled();
      expect(history.save).not.toHaveBeenCalled();
    });

    it('moves a completed card back to review and clears completedAt', async () => {
      task.status = TaskStatus.DONE;
      task.completedAt = new Date();
      query.getMany.mockResolvedValue([task]);
      transactionTasks.count.mockResolvedValue(0);

      const moved = await service.transition(taskId, userId, {
        toStatus: TaskStatus.REVIEW,
      });

      expect(moved).toMatchObject({
        status: TaskStatus.REVIEW,
        completedAt: null,
      });
      expect(history.save).toHaveBeenCalled();
    });

    it('records status history for dependents moved back to ready', async () => {
      task.status = TaskStatus.DONE;
      const dependent = makeTask({
        id: otherTaskId,
        status: TaskStatus.REVIEW,
      });
      query.getMany.mockResolvedValue([task, dependent]);
      dependencies.find.mockResolvedValue([
        { taskId: dependent.id, dependsOnTaskId: taskId },
      ]);

      await service.transition(taskId, userId, { toStatus: TaskStatus.REVIEW });

      expect(dependent.status).toBe(TaskStatus.READY);
      expect(history.save).toHaveBeenCalledWith([
        expect.objectContaining({
          taskId: otherTaskId,
          fromStatus: TaskStatus.REVIEW,
          toStatus: TaskStatus.READY,
          changedById: userId,
          changedAt: dependent.updatedAt,
        }),
      ]);
    });

    const allowed: Array<[TaskStatus, TaskStatus]> = [
      [TaskStatus.BACKLOG, TaskStatus.TODO],
      [TaskStatus.BACKLOG, TaskStatus.CANCELLED],
      [TaskStatus.TODO, TaskStatus.BACKLOG],
      [TaskStatus.TODO, TaskStatus.READY],
      [TaskStatus.TODO, TaskStatus.CANCELLED],
      [TaskStatus.READY, TaskStatus.TODO],
      [TaskStatus.READY, TaskStatus.IN_PROGRESS],
      [TaskStatus.READY, TaskStatus.CANCELLED],
      [TaskStatus.IN_PROGRESS, TaskStatus.READY],
      [TaskStatus.IN_PROGRESS, TaskStatus.REVIEW],
      [TaskStatus.IN_PROGRESS, TaskStatus.CANCELLED],
      [TaskStatus.REVIEW, TaskStatus.IN_PROGRESS],
      [TaskStatus.REVIEW, TaskStatus.DONE],
      [TaskStatus.REVIEW, TaskStatus.CANCELLED],
      [TaskStatus.DONE, TaskStatus.REVIEW],
    ];

    it.each(allowed)(
      'moves %s to %s and records the actor and history',
      async (from, to) => {
        task.status = from;
        const result = await service.transition(taskId, userId, {
          toStatus: to,
          note: 'Reviewed',
        });
        expect(result.status).toBe(to);

        expect(activities.create).toHaveBeenCalledWith({
          workspaceId,
          actorUserId: userId,
          actionType: 'TASK_STATUS_CHANGED',
          resourceType: 'task',
          resourceId: taskId,
          metadata: {
            title: 'Build profile',
            fromStatus: from,
            toStatus: to,
            note: 'Reviewed',
          },
        });

        expect(dataSource.transaction).toHaveBeenCalledTimes(1);
        expect(query.setLock).toHaveBeenCalledWith('pessimistic_write');
        expect(history.save).toHaveBeenCalledWith(
          expect.objectContaining({
            taskId,
            fromStatus: from,
            toStatus: to,
            changedById: userId,
            changedAt: expect.any(Date) as unknown,
            note: 'Reviewed',
          }),
        );
        if (to === TaskStatus.DONE)
          expect(result.completedAt).toEqual(expect.any(Date));
        if (to === TaskStatus.CANCELLED)
          expect(result.cancelledAt).toEqual(expect.any(Date));
      },
    );

    const allTransitions = Object.values(TaskStatus).flatMap((from) =>
      Object.values(TaskStatus).map((to): [TaskStatus, TaskStatus] => [
        from,
        to,
      ]),
    );
    const forbidden = allTransitions.filter(
      ([from, to]) =>
        !allowed.some(
          ([allowedFrom, allowedTo]) =>
            from === allowedFrom && to === allowedTo,
        ),
    );

    it.each(forbidden)(
      'rejects the forbidden transition %s to %s',
      async (from, to) => {
        task.status = from;
        await expect(
          service.transition(taskId, userId, { toStatus: to }),
        ).rejects.toThrow(BadRequestException);
        expect(transactionTasks.save).not.toHaveBeenCalled();
        expect(history.save).not.toHaveBeenCalled();
      },
    );

    it('still transitions the task when activity creation fails', async () => {
      task.status = TaskStatus.TODO;

      activities.create.mockRejectedValue(new Error('Activity unavailable'));

      jest
        .spyOn(
          (
            service as unknown as {
              logger: {
                error: (...args: unknown[]) => void;
              };
            }
          ).logger,
          'error',
        )
        .mockImplementation(() => undefined);

      const result = await service.transition(taskId, userId, {
        toStatus: TaskStatus.READY,
        note: 'Ready to start',
      });

      expect(result.status).toBe(TaskStatus.READY);

      expect(history.save).toHaveBeenCalledTimes(1);

      expect(activities.create).toHaveBeenCalledTimes(1);
    });

    it('rejects READY to IN_PROGRESS when active WIP is full', async () => {
      task.status = TaskStatus.READY;
      transactionTasks.count.mockResolvedValue(3);
      await expect(
        service.transition(taskId, userId, {
          toStatus: TaskStatus.IN_PROGRESS,
        }),
      ).rejects.toThrow('Active WIP limit reached');
      expect(transactionTasks.save).not.toHaveBeenCalled();
      expect(history.save).not.toHaveBeenCalled();
    });

    it('allows REVIEW to IN_PROGRESS while WIP is full because the task is already active', async () => {
      task.status = TaskStatus.REVIEW;
      transactionTasks.count.mockResolvedValue(3);
      const result = await service.transition(taskId, userId, {
        toStatus: TaskStatus.IN_PROGRESS,
      });
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
      expect(transactionTasks.count).not.toHaveBeenCalled();
    });

    it('returns 404 if the task disappears before the transaction locks it', async () => {
      query.getMany.mockResolvedValue([]);
      await expect(
        service.transition(taskId, userId, { toStatus: TaskStatus.READY }),
      ).rejects.toThrow(NotFoundException);
      expect(transactionTasks.save).not.toHaveBeenCalled();
    });

    it('propagates a history insert failure out of the transaction callback', async () => {
      task.status = TaskStatus.TODO;
      const error = new Error('History insert failed');
      history.save.mockRejectedValue(error);
      await expect(
        service.transition(taskId, userId, { toStatus: TaskStatus.READY }),
      ).rejects.toBe(error);
      // A separate real-database test is required to prove rollback.
    });
  });

  describe('assignment', () => {
    it('creates and assigns a task in the same transaction', async () => {
      transactionTasks.save.mockImplementation((value) =>
        Promise.resolve({ ...value, taskNumber: 42 }),
      );
      const result = await service.create(workspaceId, userId, {
        title: 'Assigned task',
        assigneeId: otherUserId,
        priority: TaskPriority.HIGH,
        dueDate: '2099-12-01',
      });
      expect(result).toMatchObject({
        taskKey: 'TASK-42',
        priority: TaskPriority.HIGH,
        dueAt: expect.any(Date) as unknown,
      });
      expect(assignments.save).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: result.id,
          userId: otherUserId,
          assignedById: userId,
        }),
      );
      expect(tasks.save).not.toHaveBeenCalled();
    });

    it('lets the workspace owner replace an existing assignment', async () => {
      assignments.findOne.mockResolvedValue({ taskId, userId });

      const result = await service.assign(taskId, userId, {
        userId: otherUserId,
      });

      expect(assignments.delete).toHaveBeenCalledWith({ taskId });
      expect(result.userId).toBe(otherUserId);
    });

    it('lets a member claim an unassigned task', async () => {
      workspaces.lockAssignmentMemberships.mockResolvedValue({
        ownerId: otherUserId,
      });

      const result = await service.assign(taskId, userId, { userId });

      expect(result.userId).toBe(userId);
      expect(assignments.delete).not.toHaveBeenCalled();
    });

    it('denies members assigning a task to someone else', async () => {
      workspaces.lockAssignmentMemberships.mockResolvedValue({
        ownerId: otherUserId,
      });

      await expect(
        service.assign(taskId, userId, { userId: otherUserId }),
      ).rejects.toThrow(ForbiddenException);
      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('denies a member claiming a task that already has an assignee', async () => {
      workspaces.lockAssignmentMemberships.mockResolvedValue({
        ownerId: otherUserId,
      });
      assignments.findOne.mockResolvedValue({ taskId, userId: otherUserId });

      await expect(service.assign(taskId, userId, { userId })).rejects.toThrow(
        ForbiddenException,
      );
      expect(assignments.delete).not.toHaveBeenCalled();
      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('assigns an active workspace member and records who assigned them', async () => {
      const result = await service.assign(taskId, userId, {
        userId: otherUserId,
      });
      expect(workspaces.findOneForUser).toHaveBeenCalledWith(
        workspaceId,
        otherUserId,
      );
      expect(assignments.save).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId,
          userId: otherUserId,
          assignedById: userId,
          assignedAt: expect.any(Date) as unknown,
        }),
      );
      expect(result.userId).toBe(otherUserId);
    });

    it('rejects an inactive assignee', async () => {
      users.findById.mockResolvedValue({ status: UserStatus.DISABLED });
      await expect(
        service.assign(taskId, userId, { userId: otherUserId }),
      ).rejects.toThrow('Assignee must be active');
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('rejects an assignee outside the workspace', async () => {
      workspaces.findOneForUser
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new ForbiddenException());
      await expect(
        service.assign(taskId, userId, { userId: otherUserId }),
      ).rejects.toThrow('Assignee must belong to the workspace');
      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('rejects a missing assignee', async () => {
      users.findById.mockRejectedValue(new NotFoundException('User not found'));
      await expect(
        service.assign(taskId, userId, { userId: otherUserId }),
      ).rejects.toThrow(NotFoundException);
      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('rejects assigning a task to the same assignee again', async () => {
      assignments.findOne.mockResolvedValue({ taskId, userId });
      await expect(service.assign(taskId, userId, { userId })).rejects.toThrow(
        ConflictException,
      );
      expect(assignments.save).not.toHaveBeenCalled();
    });

    it('returns null when there is no assignment', async () => {
      await expect(service.getAssignment(taskId, userId)).resolves.toBeNull();
    });

    it('returns the existing assignment', async () => {
      assignments.findOne.mockResolvedValue({
        id: 'assignment',
        taskId,
        userId: otherUserId,
        assignedById: userId,
        assignedAt: date,
      });
      const result = await service.getAssignment(taskId, userId);
      expect(result?.userId).toBe(otherUserId);
    });

    it('removes an assignment inside a transaction', async () => {
      await service.unassign(taskId, userId);
      expect(assignments.delete).toHaveBeenCalledWith({ taskId });
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });

    it('returns 404 when unassigning an unassigned task', async () => {
      assignments.delete.mockResolvedValue({ affected: 0 });
      await expect(service.unassign(taskId, userId)).rejects.toThrow(
        'Task assignment not found',
      );
    });
  });

  describe('comments', () => {
    function makeComment(authorId: string | null = userId) {
      return {
        id: commentId,
        taskId,
        authorId,
        content: 'Original',
        createdAt: date,
        updatedAt: date,
        editedAt: null,
        deletedAt: null,
      };
    }

    it('trims a new comment and derives its author from the authenticated user', async () => {
      const result = await service.addComment(taskId, userId, {
        content: '  Hello  ',
      });
      expect(comments.save).toHaveBeenCalledWith(
        expect.objectContaining({ taskId, authorId: userId, content: 'Hello' }),
      );
      expect(result.content).toBe('Hello');
      expect(result).not.toHaveProperty('deletedAt');
    });

    it('rejects a spaces-only new comment', async () => {
      await expect(
        service.addComment(taskId, userId, { content: '   ' }),
      ).rejects.toThrow(BadRequestException);
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('rejects a spaces-only comment edit', async () => {
      await expect(
        service.updateComment(taskId, commentId, userId, { content: '   ' }),
      ).rejects.toThrow(BadRequestException);
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('allows the author to edit a comment and records the edit time', async () => {
      comments.findOne.mockResolvedValue(makeComment());
      const result = await service.updateComment(taskId, commentId, userId, {
        content: '  Edited  ',
      });
      expect(result.content).toBe('Edited');
      expect(result.editedAt).toEqual(expect.any(Date));
      expect(comments.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: commentId,
            taskId,
            deletedAt: expect.anything() as unknown,
          }) as unknown,
        }),
      );
    });

    it("rejects editing another user's comment", async () => {
      comments.findOne.mockResolvedValue(makeComment(otherUserId));
      await expect(
        service.updateComment(taskId, commentId, userId, { content: 'Edited' }),
      ).rejects.toThrow(ForbiddenException);
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('returns 404 for an edit of a missing, deleted, or differently scoped comment', async () => {
      await expect(
        service.updateComment(taskId, commentId, userId, { content: 'Edited' }),
      ).rejects.toThrow('Comment not found');
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('lists live comments in chronological order and returns safe responses', async () => {
      comments.find.mockResolvedValue([makeComment()]);
      const result = await service.listComments(taskId, userId);
      expect(comments.find).toHaveBeenCalledWith({
        where: { taskId, deletedAt: expect.anything() as unknown },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      expect(result[0].id).toBe(commentId);
      expect(result[0]).not.toHaveProperty('deletedAt');
    });

    it("soft-deletes an author's own comment", async () => {
      comments.findOne.mockResolvedValue(makeComment());
      await service.removeComment(taskId, commentId, userId);
      expect(comments.save).toHaveBeenCalledWith(
        expect.objectContaining({
          deletedAt: expect.any(Date) as unknown,
          updatedAt: expect.any(Date) as unknown,
        }),
      );
      expect(comments.delete).not.toHaveBeenCalled();
    });

    it("rejects deleting another user's comment", async () => {
      comments.findOne.mockResolvedValue(makeComment(otherUserId));
      await expect(
        service.removeComment(taskId, commentId, userId),
      ).rejects.toThrow(ForbiddenException);
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('returns 404 when deleting a missing comment', async () => {
      await expect(
        service.removeComment(taskId, commentId, userId),
      ).rejects.toThrow('Comment not found');
    });
  });

  describe('dependencies', () => {
    function link(from: string, to: string) {
      return {
        id: dependencyId,
        taskId: from,
        dependsOnTaskId: to,
        createdById: userId,
        createdAt: date,
      };
    }

    beforeEach(() => {
      query.getMany.mockResolvedValue([
        task,
        makeTask({ id: otherTaskId }),
        makeTask({ id: thirdTaskId }),
      ]);
    });

    it('creates a dependency between live tasks in the same workspace', async () => {
      const result = await service.addDependency(taskId, userId, {
        dependsOnTaskId: otherTaskId,
      });
      expect(result.taskId).toBe(taskId);
      expect(result.dependsOnTaskId).toBe(otherTaskId);
      expect(result.createdById).toBe(userId);
      expect(query.where).toHaveBeenCalledWith(
        'task.workspaceId = :workspaceId',
        { workspaceId },
      );
      expect(query.andWhere).toHaveBeenCalledWith('task.deletedAt IS NULL');
      expect(query.setLock).toHaveBeenCalledWith('pessimistic_write');
    });

    it('rejects self-dependency', async () => {
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: taskId }),
      ).rejects.toThrow(BadRequestException);
      expect(dependencies.save).not.toHaveBeenCalled();
    });

    it('rejects a prerequisite absent from the live workspace task set', async () => {
      query.getMany.mockResolvedValue([task]);
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
      ).rejects.toThrow('Dependency task not found in this workspace');
      expect(dependencies.save).not.toHaveBeenCalled();
    });

    it('rejects an existing link', async () => {
      dependencies.find.mockResolvedValue([link(taskId, otherTaskId)]);
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
      ).rejects.toThrow(ConflictException);
      expect(dependencies.save).not.toHaveBeenCalled();
    });

    it('rejects a two-task cycle', async () => {
      dependencies.find.mockResolvedValue([link(otherTaskId, taskId)]);
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
      ).rejects.toThrow('Dependency would create a cycle');
      expect(dependencies.save).not.toHaveBeenCalled();
    });

    it('rejects an indirect cycle through a third task', async () => {
      dependencies.find.mockResolvedValue([
        link(otherTaskId, thirdTaskId),
        link(thirdTaskId, taskId),
      ]);
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
      ).rejects.toThrow('Dependency would create a cycle');
      expect(dependencies.save).not.toHaveBeenCalled();
    });

    it('allows a chain that does not return to the starting task', async () => {
      dependencies.find.mockResolvedValue([link(otherTaskId, thirdTaskId)]);
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
      ).resolves.toMatchObject({ taskId, dependsOnTaskId: otherTaskId });
    });

    it('returns 404 if the task disappears before it is locked', async () => {
      query.getMany.mockResolvedValue([makeTask({ id: otherTaskId })]);
      await expect(
        service.addDependency(taskId, userId, { dependsOnTaskId: otherTaskId }),
      ).rejects.toThrow('Task not found');
      expect(dependencies.save).not.toHaveBeenCalled();
    });

    it('lists dependency records in a stable order', async () => {
      dependencies.find.mockResolvedValue([link(taskId, otherTaskId)]);
      const result = await service.listDependencies(taskId, userId);
      expect(result[0].dependsOnTaskId).toBe(otherTaskId);
      expect(dependencies.find).toHaveBeenCalledWith({
        where: { taskId },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
    });

    it('returns an empty dependency list when there are no links', async () => {
      await expect(service.listDependencies(taskId, userId)).resolves.toEqual(
        [],
      );
    });

    it('deletes only a dependency belonging to the requested task', async () => {
      await service.removeDependency(taskId, userId, dependencyId);
      expect(dependencies.delete).toHaveBeenCalledWith({
        id: dependencyId,
        taskId,
      });
    });

    it('returns 404 when the link is absent or belongs to another task', async () => {
      dependencies.delete.mockResolvedValue({ affected: 0 });
      await expect(
        service.removeDependency(taskId, userId, dependencyId),
      ).rejects.toThrow('Task dependency not found');
    });
  });

  describe('blocking', () => {
    it('trims and saves the block reason without changing status', async () => {
      task.status = TaskStatus.IN_PROGRESS;
      tasks.findOne.mockResolvedValueOnce(task).mockResolvedValueOnce(
        makeTask({
          status: TaskStatus.IN_PROGRESS,
          isBlocked: true,
          blockedReason: 'Waiting for access',
          blockedAt: date,
        }),
      );
      const result = await service.block(taskId, userId, {
        reason: '  Waiting for access  ',
      });
      const [criteria, changes] = (
        transactionTasks.update.mock.calls as unknown[][]
      )[0];
      expect(criteria).toEqual(
        expect.objectContaining({
          id: taskId,
          isBlocked: false,
          deletedAt: expect.anything() as unknown,
        }),
      );
      expect(changes).toEqual({
        isBlocked: true,
        blockedReason: 'Waiting for access',
        blockedAt: expect.any(Date) as unknown,
        updatedAt: expect.any(Date) as unknown,
      });
      expect(result.isBlocked).toBe(true);
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('rejects a spaces-only block reason', async () => {
      await expect(
        service.block(taskId, userId, { reason: '   ' }),
      ).rejects.toThrow(BadRequestException);
      expect(transactionTasks.update).not.toHaveBeenCalled();
    });

    it('returns 409 when the task is already blocked', async () => {
      tasks.findOne.mockResolvedValue(makeTask({ isBlocked: true }));
      transactionTasks.update.mockResolvedValue({ affected: 0 });
      await expect(
        service.block(taskId, userId, { reason: 'Another reason' }),
      ).rejects.toThrow('Task is already blocked');
    });

    it('returns 404 if the task is deleted before the block update', async () => {
      transactionTasks.findOne.mockResolvedValue(null);
      await expect(
        service.block(taskId, userId, { reason: 'Waiting' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('clears the block fields without changing status', async () => {
      tasks.findOne
        .mockResolvedValueOnce(
          makeTask({
            status: TaskStatus.IN_PROGRESS,
            isBlocked: true,
            blockedReason: 'Waiting',
            blockedAt: date,
          }),
        )
        .mockResolvedValueOnce(makeTask({ status: TaskStatus.IN_PROGRESS }));
      const result = await service.unblock(taskId, userId);
      expect(transactionTasks.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: taskId, isBlocked: true }),
        {
          isBlocked: false,
          blockedReason: null,
          blockedAt: null,
          updatedAt: expect.any(Date) as unknown,
        },
      );
      expect(result.isBlocked).toBe(false);
      expect(result.blockedReason).toBeNull();
      expect(result.blockedAt).toBeNull();
      expect(result.status).toBe(TaskStatus.IN_PROGRESS);
    });

    it('returns 409 when the task is already unblocked', async () => {
      transactionTasks.update.mockResolvedValue({ affected: 0 });
      await expect(service.unblock(taskId, userId)).rejects.toThrow(
        'Task is not blocked',
      );
    });

    it('returns 404 if the task is deleted before the unblock update', async () => {
      transactionTasks.findOne.mockResolvedValue(null);
      await expect(service.unblock(taskId, userId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('deletion while waiting for a task lock', () => {
    const operations: Array<[string, () => Promise<unknown>]> = [
      ['assign', () => service.assign(taskId, userId, { userId: otherUserId })],
      ['unassign', () => service.unassign(taskId, userId)],
      [
        'addComment',
        () => service.addComment(taskId, userId, { content: 'Hello' }),
      ],
      [
        'updateComment',
        () =>
          service.updateComment(taskId, commentId, userId, {
            content: 'Edited',
          }),
      ],
      ['removeComment', () => service.removeComment(taskId, commentId, userId)],
    ];

    it.each(operations)(
      '%s rechecks that the locked task still exists',
      async (_, run) => {
        transactionTasks.findOne.mockResolvedValue(null);
        await expect(run()).rejects.toThrow(NotFoundException);
        expect(assignments.save).not.toHaveBeenCalled();
        expect(assignments.delete).not.toHaveBeenCalled();
        expect(comments.save).not.toHaveBeenCalled();
      },
    );
  });

  describe('cancelled tasks', () => {
    const mutatingOperations: Array<[string, () => Promise<unknown>]> = [
      [
        'update',
        () =>
          service.update(taskId, userId, {
            title: 'Updated',
            dueDate: '2026-12-01',
          }),
      ],
      ['assign', () => service.assign(taskId, userId, { userId: otherUserId })],
      ['unassign', () => service.unassign(taskId, userId)],
      [
        'block',
        () => service.block(taskId, userId, { reason: 'Waiting for access' }),
      ],
      ['unblock', () => service.unblock(taskId, userId)],
      [
        'addDependency',
        () =>
          service.addDependency(taskId, userId, {
            dependsOnTaskId: otherTaskId,
          }),
      ],
      [
        'removeDependency',
        () => service.removeDependency(taskId, userId, dependencyId),
      ],
      [
        'addComment',
        () => service.addComment(taskId, userId, { content: 'Hello' }),
      ],
      [
        'updateComment',
        () =>
          service.updateComment(taskId, commentId, userId, {
            content: 'Edited',
          }),
      ],
      ['removeComment', () => service.removeComment(taskId, commentId, userId)],
    ];

    it.each(mutatingOperations)(
      '%s rejects modifying a cancelled task',
      async (_, run) => {
        const cancelled = makeTask({
          status: TaskStatus.CANCELLED,
          isBlocked: true,
        });
        tasks.findOne.mockResolvedValue(cancelled);
        await expect(run()).rejects.toThrow(ConflictException);
        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(tasks.update).not.toHaveBeenCalled();
        expect(dependencies.delete).not.toHaveBeenCalled();
      },
    );

    const lockedMutatingOperations: Array<[string, () => Promise<unknown>]> = [
      ['assign', () => service.assign(taskId, userId, { userId: otherUserId })],
      ['unassign', () => service.unassign(taskId, userId)],
      [
        'addComment',
        () => service.addComment(taskId, userId, { content: 'Hello' }),
      ],
      [
        'updateComment',
        () =>
          service.updateComment(taskId, commentId, userId, {
            content: 'Edited',
          }),
      ],
      ['removeComment', () => service.removeComment(taskId, commentId, userId)],
    ];

    it.each(lockedMutatingOperations)(
      '%s rejects if the task becomes cancelled before acquiring the lock',
      async (_, run) => {
        transactionTasks.findOne.mockResolvedValue(
          makeTask({ status: TaskStatus.CANCELLED }),
        );
        await expect(run()).rejects.toThrow(ConflictException);
        expect(assignments.save).not.toHaveBeenCalled();
        expect(assignments.delete).not.toHaveBeenCalled();
        expect(comments.save).not.toHaveBeenCalled();
      },
    );

    it('still allows reading and deleting a cancelled task', async () => {
      const cancelled = makeTask({
        status: TaskStatus.CANCELLED,
        cancelledAt: date,
      });
      tasks.findOne.mockResolvedValue(cancelled);

      const found = await service.findById(taskId, userId);
      expect(found.status).toBe(TaskStatus.CANCELLED);

      await expect(service.getAssignment(taskId, userId)).resolves.toBeNull();
      await expect(service.listComments(taskId, userId)).resolves.toEqual([]);
      await expect(service.listDependencies(taskId, userId)).resolves.toEqual(
        [],
      );

      await service.remove(taskId, userId);
      expect(transactionTasks.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: taskId }),
        {
          deletedAt: expect.any(Date) as unknown,
          updatedAt: expect.any(Date) as unknown,
        },
      );
    });
  });
});
