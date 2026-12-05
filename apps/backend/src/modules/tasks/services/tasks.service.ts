import {
  assertDateNotBeforeToday,
  assertWorkspaceWritable,
  defaultWorkspaceTimeZone,
  workspaceCalendarDate,
} from '../../workspaces/workspace-policy';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, Repository, EntityManager } from 'typeorm';
import { Workspace } from '../../workspaces/entities/workspace.entity';

import { notifyTask } from '../../notifications/notification-events';
import { TaskStatus, UserStatus } from '../../../database/enums/database.enums';
import { ActivitiesService } from '../../activities/services/activities.service';
import { UsersService } from '../../users/services/users.service';
import { WorkspacesService } from '../../workspaces/services/workspaces.service';
import { AssignTaskDto } from '../dto/assign-task.dto';
import { CreateTaskDto } from '../dto/create-task.dto';
import { TaskAssignmentResponseDto } from '../dto/task-assignment-response.dto';
import { TaskBoardResponseDto } from '../dto/task-board-response.dto';
import { TaskResponseDto } from '../dto/task-response.dto';
import { TransitionTaskDto } from '../dto/transition-task.dto';
import { UpdateTaskDto } from '../dto/update-task.dto';
import { TaskAssignment } from '../entities/task-assignment.entity';
import { TaskStatusHistory } from '../entities/task-status-history.entity';
import { taskDeadline } from '../workspace-calendar';
import { Task } from '../entities/task.entity';
import { TaskAssignmentMapper } from '../mappers/task-assignment.mapper';
import { TaskMapper } from '../mappers/task.mapper';
import { CreateTaskCommentDto } from '../dto/create-task-comment.dto';
import { TaskCommentResponseDto } from '../dto/task-comment-response.dto';
import { TaskComment } from '../entities/task-comment.entity';
import { TaskCommentMapper } from '../mappers/task-comment.mapper';
import { CreateTaskDependencyDto } from '../dto/create-task-dependency.dto';
import { TaskDependencyResponseDto } from '../dto/task-dependency-response.dto';
import { TaskDependency } from '../entities/task-dependency.entity';
import { TaskDependencyMapper } from '../mappers/task-dependency.mapper';
import { BlockTaskDto } from '../dto/block-task.dto';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly workspacesService: WorkspacesService,
    private readonly usersService: UsersService,
    private readonly dataSource: DataSource,
    private readonly activitiesService: ActivitiesService,
  ) {}

  async create(
    workspaceId: string,
    userId: string,
    dto: CreateTaskDto,
  ): Promise<TaskResponseDto> {
    const title = dto.title.trim();

    if (!title) {
      throw new BadRequestException('Task title is required');
    }

    const workspace = await this.workspacesService.findOneForUser(
      workspaceId,
      userId,
    );
    assertWorkspaceWritable(workspace);
    if (dto.assigneeId)
      await this.validateAssignee(workspaceId, dto.assigneeId);

    const now = new Date();

    const dueAt = this.resolveDueAt(
      dto.dueDate,
      dto.dueAt,
      workspace.reportingTimeZone ?? defaultWorkspaceTimeZone,
    );

    const task = this.tasksRepository.create({
      id: randomUUID(),
      workspaceId,
      creatorId: userId,
      title,
      description: dto.description ?? null,
      acceptanceCriteria: dto.acceptanceCriteria ?? null,
      status: TaskStatus.BACKLOG,
      priority: dto.priority ?? null,
      position: 0,
      isBlocked: false,
      blockedReason: null,
      blockedAt: null,
      dueAt,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      cancelledAt: null,
      deletedAt: null,
    });

    const assigneeId = dto.assigneeId;

    const savedTask = await this.dataSource.transaction(async (manager) => {
      const lockedWorkspace = await manager.getRepository(Workspace).findOne({
        where: { id: workspaceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!lockedWorkspace) {
        throw new NotFoundException('Workspace not found');
      }

      assertWorkspaceWritable(lockedWorkspace);

      const tasksRepository = manager.getRepository(Task);

      const taskNumberResult = await tasksRepository
        .createQueryBuilder('task')
        .withDeleted()
        .select('MAX(task.taskNumber)', 'max')
        .where('task.workspaceId = :workspaceId', { workspaceId })
        .getRawOne<{ max: number | string | null }>();

      task.taskNumber = Number(taskNumberResult?.max ?? 0) + 1;

      if (assigneeId) {
        this.assertCanAssign(lockedWorkspace.ownerId, userId, assigneeId);
        await this.workspacesService.lockAssignmentMemberships(
          manager,
          workspaceId,
          userId,
          assigneeId,
        );
      }

      const saved = await tasksRepository.save(task);

      if (assigneeId) {
        await this.createAssignment(manager, saved.id, userId, assigneeId);

        if (assigneeId !== userId) {
          await notifyTask(
            manager,
            saved,
            userId,
            `create:${saved.id}`,
            'assignments',
            { assigneeId },
          );
        }
      }

      return saved;
    });

    await this.recordTaskActivity(
      workspaceId,
      userId,
      savedTask.id,
      'TASK_CREATED',
      {
        title: savedTask.title,
        status: savedTask.status,
        priority: savedTask.priority,
      },
    );

    if (assigneeId) {
      await this.recordTaskActivity(
        workspaceId,
        userId,
        savedTask.id,
        'TASK_ASSIGNED',
        {
          title: savedTask.title,
          assigneeId,
        },
      );
    }
    return TaskMapper.toResponse(savedTask);
  }

  async getBoard(
    workspaceId: string,
    userId: string,
  ): Promise<TaskBoardResponseDto> {
    const settings = await this.workspacesService.getKanbanSettings(
      workspaceId,
      userId,
    );

    const tasks = await this.tasksRepository.find({
      where: {
        workspaceId,
        deletedAt: IsNull(),
      },
      order: {
        position: 'ASC',
        createdAt: 'ASC',
        id: 'ASC',
      },
    });

    const assignments = tasks.length
      ? await this.dataSource.getRepository(TaskAssignment).find({
          where: { taskId: In(tasks.map((task) => task.id)) },
          select: { taskId: true, userId: true },
        })
      : [];
    const activeCount = tasks.filter(
      (task) =>
        task.status === TaskStatus.IN_PROGRESS ||
        task.status === TaskStatus.REVIEW,
    ).length;

    const columns = Object.values(TaskStatus).map((status) => ({
      status,
      tasks: tasks
        .filter((task) => task.status === status)
        .map((task) => TaskMapper.toResponse(task)),
    }));

    return {
      workspaceId,
      reportingTimeZone: settings.reportingTimeZone ?? defaultWorkspaceTimeZone,
      activeWipLimit: settings.activeWipLimit,
      activeCount,
      assigneesByTaskId: Object.fromEntries(
        assignments.map((assignment) => [assignment.taskId, assignment.userId]),
      ),
      columns,
    };
  }

  async findById(taskId: string, userId: string): Promise<TaskResponseDto> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    await this.workspacesService.findOneForUser(task.workspaceId, userId);

    return TaskMapper.toResponse(task);
  }

  async update(
    taskId: string,
    userId: string,
    dto: UpdateTaskDto,
  ): Promise<TaskResponseDto> {
    const editsDetails =
      dto.title !== undefined ||
      dto.description !== undefined ||
      dto.acceptanceCriteria !== undefined ||
      dto.priority !== undefined ||
      dto.dueAt !== undefined ||
      dto.dueDate !== undefined;

    if (!editsDetails && dto.position === undefined) {
      throw new BadRequestException('No changes provided');
    }

    if (dto.title === null || (dto.title !== undefined && !dto.title.trim())) {
      throw new BadRequestException('Task title is required');
    }

    const task = await this.tasksRepository.findOne({
      where: {
        id: taskId,
        deletedAt: IsNull(),
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      task.workspaceId,
      userId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(task);

    const changes: Partial<Task> = {
      updatedAt: new Date(),
    };

    if (dto.title !== undefined) {
      changes.title = dto.title.trim();
    }

    if (dto.description !== undefined) {
      changes.description = dto.description;
    }

    if (dto.acceptanceCriteria !== undefined) {
      changes.acceptanceCriteria = dto.acceptanceCriteria;
    }

    if (dto.priority !== undefined) {
      changes.priority = dto.priority;
    }

    if (dto.dueDate !== undefined || dto.dueAt !== undefined) {
      changes.dueAt = this.resolveDueAt(
        dto.dueDate,
        dto.dueAt,
        workspace.reportingTimeZone ?? defaultWorkspaceTimeZone,
        task.dueAt,
      );
    }

    if (dto.position !== undefined) {
      changes.position = dto.position;
    }

    const result = await this.dataSource.transaction(async (manager) => {
      if (editsDetails) {
        await this.lockTaskForControl(manager, task, userId);
      }

      return manager.getRepository(Task).update(
        { id: taskId, deletedAt: IsNull() },
        changes,
      );
    });

    if (!result.affected) {
      throw new NotFoundException('Task not found');
    }

    const updatedTask = await this.tasksRepository.findOne({
      where: {
        id: taskId,
        deletedAt: IsNull(),
      },
    });

    if (!updatedTask) {
      throw new NotFoundException('Task not found');
    }

    await this.recordTaskActivity(
      task.workspaceId,
      userId,
      taskId,
      'TASK_UPDATED',
      {
        title: updatedTask.title,
        changes: dto,
      },
    );

    return TaskMapper.toResponse(updatedTask);
  }

  async transition(
    taskId: string,
    userId: string,
    dto: TransitionTaskDto,
  ): Promise<TaskResponseDto> {
    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    assertWorkspaceWritable(
      await this.workspacesService.findOneForUser(
        existingTask.workspaceId,
        userId,
      ),
    );

    const settings =
      dto.toStatus === TaskStatus.IN_PROGRESS ||
      dto.toStatus === TaskStatus.REVIEW
        ? await this.workspacesService.getKanbanSettings(
            existingTask.workspaceId,
            userId,
          )
        : null;

    const result = await this.dataSource.transaction(async (manager) => {
      const workspace =
        await this.workspacesService.lockWritableWorkspaceForMember(
          manager,
          existingTask.workspaceId,
          userId,
        );
      const tasksRepository = manager.getRepository(Task);

      const workspaceTasks = await tasksRepository
        .createQueryBuilder('task')
        .where('task.workspaceId = :workspaceId', {
          workspaceId: existingTask.workspaceId,
        })
        .andWhere('task.deletedAt IS NULL')
        .orderBy('task.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();

      const task = workspaceTasks.find((item) => item.id === taskId);

      if (!task) {
        throw new NotFoundException('Task not found');
      }

      await this.assertCanControlTask(
        manager,
        taskId,
        workspace.ownerId,
        userId,
      );

      if (task.isBlocked) {
        throw new BadRequestException(`Task is blocked`);
      }

      if (!this.isAllowedTransition(task.status, dto.toStatus)) {
        throw new BadRequestException(
          `Cannot move task from ${task.status} to ${dto.toStatus}`,
        );
      }
      if (
        dto.toStatus === TaskStatus.REVIEW ||
        dto.toStatus === TaskStatus.DONE
      ) {
        const dependencies = await manager.getRepository(TaskDependency).find({
          where: { taskId },
        });

        const hasUnfinishedDependency = dependencies.some(
          (dependency) =>
            workspaceTasks.find(
              (item) => item.id === dependency.dependsOnTaskId,
            )?.status !== TaskStatus.DONE,
        );

        if (hasUnfinishedDependency) {
          throw new BadRequestException(
            'All task dependencies must be completed first',
          );
        }
      }

      if (
        (task.status === TaskStatus.READY &&
          dto.toStatus === TaskStatus.IN_PROGRESS) ||
        (task.status === TaskStatus.DONE && dto.toStatus === TaskStatus.REVIEW)
      ) {
        const activeCount = await tasksRepository.count({
          where: {
            workspaceId: task.workspaceId,
            deletedAt: IsNull(),
            status: In([TaskStatus.IN_PROGRESS, TaskStatus.REVIEW]),
          },
        });

        if (activeCount >= settings!.activeWipLimit) {
          throw new ConflictException('Active WIP limit reached');
        }
      }

      const now = new Date();
      const previousStatus = task.status;

      task.status = dto.toStatus;
      task.updatedAt = now;

      if (dto.toStatus === TaskStatus.DONE) {
        task.completedAt = now;
      } else if (previousStatus === TaskStatus.DONE) {
        task.completedAt = null;
      }

      if (dto.toStatus === TaskStatus.CANCELLED) {
        task.cancelledAt = now;
      } else if (previousStatus === TaskStatus.CANCELLED) {
        task.cancelledAt = null;
      }

      await tasksRepository.save(task);

      if (dto.toStatus === TaskStatus.CANCELLED) {
        await manager.getRepository(TaskDependency).delete({
          dependsOnTaskId: taskId,
        });
      }

      const historyRepository = manager.getRepository(TaskStatusHistory);

      if (
        previousStatus === TaskStatus.DONE &&
        dto.toStatus === TaskStatus.REVIEW
      ) {
        const dependencies = await manager.getRepository(TaskDependency).find({
          where: {
            taskId: In(workspaceTasks.map((item) => item.id)),
          },
        });

        const toCheck = [taskId];
        const affectedTasks: Task[] = [];
        const affectedHistory: TaskStatusHistory[] = [];

        while (toCheck.length > 0) {
          const current = toCheck.pop()!;

          for (const dependency of dependencies) {
            if (dependency.dependsOnTaskId !== current) {
              continue;
            }

            const dependentTask = workspaceTasks.find(
              (item) => item.id === dependency.taskId,
            );

            if (
              dependentTask &&
              (dependentTask.status === TaskStatus.REVIEW ||
                dependentTask.status === TaskStatus.DONE)
            ) {
              affectedHistory.push(
                historyRepository.create({
                  id: randomUUID(),
                  taskId: dependentTask.id,
                  fromStatus: dependentTask.status,
                  toStatus: TaskStatus.READY,
                  changedById: userId,
                  changedAt: now,
                  note: null,
                }),
              );
              dependentTask.status = TaskStatus.READY;
              dependentTask.completedAt = null;
              dependentTask.updatedAt = now;

              affectedTasks.push(dependentTask);
              toCheck.push(dependentTask.id);
            }
          }
        }

        if (affectedTasks.length > 0) {
          await tasksRepository.save(affectedTasks);
          await historyRepository.save(affectedHistory);
                
          for (let i = 0; i < affectedTasks.length; i++) {
            await notifyTask(
              manager,
              affectedTasks[i],
              userId,
              `status:${affectedHistory[i].id}`,
              'status',
            );
          }
        }
      }

      const history = historyRepository.create({
        id: randomUUID(),
        taskId,
        fromStatus: previousStatus,
        toStatus: dto.toStatus,
        changedById: userId,
        changedAt: now,
        note: dto.note ?? null,
      });

      await historyRepository.save(history);
      await notifyTask(manager, task, userId, `status:${history.id}`, 'status');

      return {
        response: TaskMapper.toResponse(task),
        previousStatus,
      };
    });

    await this.recordTaskActivity(
      existingTask.workspaceId,
      userId,
      taskId,
      'TASK_STATUS_CHANGED',
      {
        title: result.response.title,
        fromStatus: result.previousStatus,
        toStatus: result.response.status,
        note: dto.note ?? null,
      },
    );

    return result.response;
  }

  async remove(taskId: string, userId: string): Promise<void> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    assertWorkspaceWritable(
      await this.workspacesService.findOneForUser(task.workspaceId, userId),
    );

    const now = new Date();

    await this.dataSource.transaction(async (manager) => {
      const workspace =
        await this.workspacesService.lockWritableWorkspaceForMember(
          manager,
          task.workspaceId,
          userId,
        );

      if (workspace.ownerId !== userId) {
        throw new ForbiddenException(
          'Only the workspace owner can delete tasks',
        );
      }

      const result = await manager.getRepository(Task).update(
        { id: taskId, deletedAt: IsNull() },
        {
          deletedAt: now,
          updatedAt: now,
        },
      );

      if (!result.affected) {
        throw new NotFoundException('Task not found');
      }

      await manager.getRepository(TaskDependency).delete({
        dependsOnTaskId: taskId,
      });

      await notifyTask(manager, task, userId, `delete:${taskId}`, 'status', {
        deleted: true,
      });
    });

    await this.recordTaskActivity(
      task.workspaceId,
      userId,
      taskId,
      'TASK_DELETED',
      {
        title: task.title,
      },
    );
  }

  async assign(
    taskId: string,
    actorId: string,
    dto: AssignTaskDto,
  ): Promise<TaskAssignmentResponseDto> {
    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      existingTask.workspaceId,
      actorId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(existingTask);

    await this.validateAssignee(existingTask.workspaceId, dto.userId);

    const result = await this.dataSource.transaction(async (manager) => {
      const lockedWorkspace =
        await this.workspacesService.lockAssignmentMemberships(
          manager,
          existingTask.workspaceId,
          actorId,
          dto.userId,
        );

      this.assertCanAssign(lockedWorkspace.ownerId, actorId, dto.userId);

      const task = await manager.getRepository(Task).findOne({
        where: { id: taskId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!task) {
        throw new NotFoundException('Task not found');
      }

      this.assertTaskMutable(task);

      const assignmentsRepository = manager.getRepository(TaskAssignment);

      const existingAssignment = await assignmentsRepository.findOne({
        where: { taskId },
      });

      if (existingAssignment) {
        if (lockedWorkspace.ownerId !== actorId) {
          throw new ForbiddenException(
            'Only the workspace owner can reassign this task',
          );
        }
        if (existingAssignment.userId === dto.userId) {
          throw new ConflictException('Task already assigned');
        }
        await assignmentsRepository.delete({ taskId });
      }

      const savedAssignment = await this.createAssignment(
        manager,
        taskId,
        actorId,
        dto.userId,
      );

      if (dto.userId !== actorId) {
        await notifyTask(
          manager,
          task,
          actorId,
          `assignment:${savedAssignment.id}`,
          'assignments',
          { assigneeId: dto.userId },
        );
      }

      return TaskAssignmentMapper.toResponse(savedAssignment);
    });

    await this.recordTaskActivity(
      existingTask.workspaceId,
      actorId,
      taskId,
      'TASK_ASSIGNED',
      {
        title: existingTask.title,
        assigneeId: dto.userId,
      },
    );

    return result;
  }

  async addDependency(
    taskId: string,
    userId: string,
    dto: CreateTaskDependencyDto,
  ): Promise<TaskDependencyResponseDto> {
    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    assertWorkspaceWritable(
      await this.workspacesService.findOneForUser(
        existingTask.workspaceId,
        userId,
      ),
    );
    this.assertTaskMutable(existingTask);

    return this.dataSource.transaction(async (manager) => {
      const workspace =
        await this.workspacesService.lockWritableWorkspaceForMember(
          manager,
          existingTask.workspaceId,
          userId,
        );
      const workspaceTasks = await manager
        .getRepository(Task)
        .createQueryBuilder('task')
        .where('task.workspaceId = :workspaceId', {
          workspaceId: existingTask.workspaceId,
        })
        .andWhere('task.deletedAt IS NULL')
        .orderBy('task.id', 'ASC')
        .setLock('pessimistic_write')
        .getMany();

      const task = workspaceTasks.find((item) => item.id === taskId);

      if (!task) {
        throw new NotFoundException('Task not found');
      }

      this.assertTaskMutable(task);
      await this.assertCanControlTask(
        manager,
        taskId,
        workspace.ownerId,
        userId,
      );

      if (taskId === dto.dependsOnTaskId) {
        throw new BadRequestException('A task cannot depend on itself');
      }

      const prerequisite = workspaceTasks.find(
        (item) => item.id === dto.dependsOnTaskId,
      );

      if (!prerequisite) {
        throw new NotFoundException(
          'Dependency task not found in this workspace',
        );
      }

      if (prerequisite.status === TaskStatus.CANCELLED) {
        throw new BadRequestException('Cannot depend on a cancelled task');
      }

      const dependenciesRepository = manager.getRepository(TaskDependency);

      const existingDependencies = await dependenciesRepository.find({
        where: {
          taskId: In(workspaceTasks.map((item) => item.id)),
        },
      });

      const duplicate = existingDependencies.some(
        (item) =>
          item.taskId === taskId &&
          item.dependsOnTaskId === dto.dependsOnTaskId,
      );

      if (duplicate) {
        throw new ConflictException('Task dependency already exists');
      }

      const visited = new Set<string>();
      const toCheck = [dto.dependsOnTaskId];

      while (toCheck.length > 0) {
        const current = toCheck.pop()!;

        if (current === taskId) {
          throw new BadRequestException('Dependency would create a cycle');
        }

        if (visited.has(current)) {
          continue;
        }

        visited.add(current);

        for (const dependency of existingDependencies) {
          if (dependency.taskId === current) {
            toCheck.push(dependency.dependsOnTaskId);
          }
        }
      }

      const dependency = dependenciesRepository.create({
        id: randomUUID(),
        taskId,
        dependsOnTaskId: dto.dependsOnTaskId,
        createdById: userId,
        createdAt: new Date(),
      });

      const savedDependency = await dependenciesRepository.save(dependency);

      return TaskDependencyMapper.toResponse(savedDependency);
    });
  }

  async listDependencies(
    taskId: string,
    userId: string,
  ): Promise<TaskDependencyResponseDto[]> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    await this.workspacesService.findOneForUser(task.workspaceId, userId);

    const dependencies = await this.dataSource
      .getRepository(TaskDependency)
      .find({
        where: { taskId },
        order: {
          createdAt: 'ASC',
          id: 'ASC',
        },
      });

    return dependencies.map((dependency) =>
      TaskDependencyMapper.toResponse(dependency),
    );
  }

  async removeDependency(
    taskId: string,
    userId: string,
    dependencyId: string,
  ): Promise<void> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      task.workspaceId,
      userId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(task);
    await this.dataSource.transaction(async (manager) => {
      await this.lockTaskForControl(manager, task, userId);

      const result = await manager
        .getRepository(TaskDependency)
        .delete({ id: dependencyId, taskId });

      if (!result.affected) {
        throw new NotFoundException('Task dependency not found');
      }
    });
  }

  async block(
    taskId: string,
    userId: string,
    dto: BlockTaskDto,
  ): Promise<TaskResponseDto> {
    const reason = dto.reason.trim();

    if (!reason) {
      throw new BadRequestException('Block reason is required');
    }

    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      task.workspaceId,
      userId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(task);

    const now = new Date();

    await this.dataSource.transaction(async (manager) => {
      await this.lockTaskForControl(manager, task, userId);

      const result = await manager.getRepository(Task).update(
        { id: taskId, deletedAt: IsNull(), isBlocked: false },
        {
          isBlocked: true,
          blockedReason: reason,
          blockedAt: now,
          updatedAt: now,
        },
      );

      if (!result.affected) {
        throw new ConflictException('Task is already blocked');
      }
    });

    await this.recordTaskActivity(
      task.workspaceId,
      userId,
      taskId,
      'TASK_BLOCKED',
      { title: task.title, reason },
    );

    return this.findById(taskId, userId);
  }

  async unblock(taskId: string, userId: string): Promise<TaskResponseDto> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      task.workspaceId,
      userId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(task);

    await this.dataSource.transaction(async (manager) => {
      await this.lockTaskForControl(manager, task, userId);

      const result = await manager.getRepository(Task).update(
        { id: taskId, deletedAt: IsNull(), isBlocked: true },
        {
          isBlocked: false,
          blockedReason: null,
          blockedAt: null,
          updatedAt: new Date(),
        },
      );

      if (!result.affected) {
        throw new ConflictException('Task is not blocked');
      }
    });

    await this.recordTaskActivity(
      task.workspaceId,
      userId,
      taskId,
      'TASK_UNBLOCKED',
      { title: task.title },
    );

    return this.findById(taskId, userId);
  }

  async getWatch(
    taskId: string,
    userId: string,
  ): Promise<{ watching: boolean }> {
    await this.findById(taskId, userId);
    const rows: unknown[] = await this.dataSource.query(
      'SELECT 1 FROM task_watchers WHERE task_id = ? AND user_id = ?',
      [taskId, userId],
    );
    return { watching: rows.length > 0 };
  }

  async setWatch(
    taskId: string,
    userId: string,
    watching: boolean,
  ): Promise<{ watching: boolean }> {
    await this.findById(taskId, userId);
    if (watching) {
      await this.dataSource.query(
        `INSERT INTO task_watchers (task_id, user_id) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE user_id = task_watchers.user_id`,
        [taskId, userId],
      );
    } else {
      await this.dataSource.query(
        'DELETE FROM task_watchers WHERE task_id = ? AND user_id = ?',
        [taskId, userId],
      );
    }
    return { watching };
  }

  async getAssignment(
    taskId: string,
    userId: string,
  ): Promise<TaskAssignmentResponseDto | null> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    await this.workspacesService.findOneForUser(task.workspaceId, userId);

    const assignment = await this.dataSource
      .getRepository(TaskAssignment)
      .findOne({ where: { taskId } });

    return assignment ? TaskAssignmentMapper.toResponse(assignment) : null;
  }

  async unassign(taskId: string, userId: string): Promise<void> {
    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      existingTask.workspaceId,
      userId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(existingTask);

    await this.dataSource.transaction(async (manager) => {
      await this.lockTaskForControl(manager, existingTask, userId);

      const result = await manager
        .getRepository(TaskAssignment)
        .delete({ taskId });

      if (!result.affected) {
        throw new NotFoundException('Task assignment not found');
      }
    });

    await this.recordTaskActivity(
      existingTask.workspaceId,
      userId,
      taskId,
      'TASK_UNASSIGNED',
      {
        title: existingTask.title,
      },
    );
  }

  async addComment(
    taskId: string,
    userId: string,
    dto: CreateTaskCommentDto,
  ): Promise<TaskCommentResponseDto> {
    const content = dto.content.trim();

    if (!content) {
      throw new BadRequestException('Comment content is required');
    }

    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    const workspace = await this.workspacesService.findOneForUser(
      existingTask.workspaceId,
      userId,
    );

    assertWorkspaceWritable(workspace);
    this.assertTaskMutable(existingTask);

    return this.dataSource.transaction(async (manager) => {
      const task = await manager.getRepository(Task).findOne({
        where: { id: taskId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!task) {
        throw new NotFoundException('Task not found');
      }

      this.assertTaskMutable(task);

      const now = new Date();

      const repository = manager.getRepository(TaskComment);

      const comment = repository.create({
        id: randomUUID(),
        taskId,
        authorId: userId,
        content,
        createdAt: now,
        updatedAt: now,
        editedAt: null,
        deletedAt: null,
      });

      const savedComment = await repository.save(comment);

      await notifyTask(
        manager,
        task,
        userId,
        `comment:${savedComment.id}`,
        'comments',
      );

      return TaskCommentMapper.toResponse(savedComment);
    });
  }

  async updateComment(
    taskId: string,
    commentId: string,
    userId: string,
    dto: CreateTaskCommentDto,
  ): Promise<TaskCommentResponseDto> {
    const content = dto.content.trim();

    if (!content) {
      throw new BadRequestException('Comment content is required');
    }

    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    assertWorkspaceWritable(
      await this.workspacesService.findOneForUser(
        existingTask.workspaceId,
        userId,
      ),
    );
    this.assertTaskMutable(existingTask);

    return this.dataSource.transaction(async (manager) => {
      const task = await manager.getRepository(Task).findOne({
        where: { id: taskId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!task) {
        throw new NotFoundException('Task not found');
      }

      this.assertTaskMutable(task);

      const commentsRepository = manager.getRepository(TaskComment);

      const comment = await commentsRepository.findOne({
        where: {
          id: commentId,
          taskId,
          deletedAt: IsNull(),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!comment) {
        throw new NotFoundException('Comment not found');
      }

      if (comment.authorId !== userId) {
        throw new ForbiddenException('Only the author can edit this comment');
      }

      const now = new Date();

      comment.content = content;
      comment.updatedAt = now;
      comment.editedAt = now;

      const savedComment = await commentsRepository.save(comment);

      return TaskCommentMapper.toResponse(savedComment);
    });
  }

  async listComments(
    taskId: string,
    userId: string,
  ): Promise<TaskCommentResponseDto[]> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    await this.workspacesService.findOneForUser(task.workspaceId, userId);

    const comments = await this.dataSource.getRepository(TaskComment).find({
      where: {
        taskId,
        deletedAt: IsNull(),
      },
      order: {
        createdAt: 'ASC',
        id: 'ASC',
      },
    });

    return comments.map((comment) => TaskCommentMapper.toResponse(comment));
  }

  async removeComment(
    taskId: string,
    commentId: string,
    userId: string,
  ): Promise<void> {
    const existingTask = await this.tasksRepository.findOne({
      where: { id: taskId, deletedAt: IsNull() },
    });

    if (!existingTask) {
      throw new NotFoundException('Task not found');
    }

    assertWorkspaceWritable(
      await this.workspacesService.findOneForUser(
        existingTask.workspaceId,
        userId,
      ),
    );
    this.assertTaskMutable(existingTask);

    await this.dataSource.transaction(async (manager) => {
      const task = await manager.getRepository(Task).findOne({
        where: { id: taskId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!task) {
        throw new NotFoundException('Task not found');
      }

      this.assertTaskMutable(task);

      const commentsRepository = manager.getRepository(TaskComment);

      const comment = await commentsRepository.findOne({
        where: {
          id: commentId,
          taskId,
          deletedAt: IsNull(),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!comment) {
        throw new NotFoundException('Comment not found');
      }

      if (comment.authorId !== userId) {
        throw new ForbiddenException('Only the author can delete this comment');
      }

      const now = new Date();

      comment.deletedAt = now;
      comment.updatedAt = now;

      await commentsRepository.save(comment);
    });
  }

  private assertCanAssign(
    ownerId: string,
    actorId: string,
    assigneeId: string,
  ): void {
    if (actorId !== ownerId && actorId !== assigneeId) {
      throw new ForbiddenException(
        'Only the workspace owner can assign tasks to others',
      );
    }
  }

  private async assertCanControlTask(
    manager: EntityManager,
    taskId: string,
    ownerId: string,
    userId: string,
  ): Promise<void> {
    if (ownerId === userId) return;

    const assignment = await manager.getRepository(TaskAssignment).findOne({
      where: { taskId },
    });

    if (assignment && assignment.userId !== userId) {
      throw new ForbiddenException(
        'Only the assignee or workspace owner can change this task',
      );
    }
  }

  private async lockTaskForControl(
    manager: EntityManager,
    existingTask: Task,
    userId: string,
  ): Promise<void> {
    const workspace =
      await this.workspacesService.lockWritableWorkspaceForMember(
        manager,
        existingTask.workspaceId,
        userId,
      );
    const task = await manager.getRepository(Task).findOne({
      where: { id: existingTask.id, deletedAt: IsNull() },
      lock: { mode: 'pessimistic_write' },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    this.assertTaskMutable(task);
    await this.assertCanControlTask(
      manager,
      task.id,
      workspace.ownerId,
      userId,
    );
  }

  private async createAssignment(
    manager: EntityManager,
    taskId: string,
    actorId: string,
    assigneeId: string,
  ): Promise<TaskAssignment> {
    const assignmentsRepository = manager.getRepository(TaskAssignment);

    const assignment = assignmentsRepository.create({
      id: randomUUID(),
      taskId,
      userId: assigneeId,
      assignedById: actorId,
      assignedAt: new Date(),
    });

    return assignmentsRepository.save(assignment);
  }

  private async validateAssignee(workspaceId: string, userId: string) {
    const assignee = await this.usersService.findById(userId);
    if (assignee.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Assignee must be active');
    }
    try {
      await this.workspacesService.findOneForUser(workspaceId, userId);
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw new BadRequestException('Assignee must belong to the workspace');
      }
      throw error;
    }
  }

  private resolveDueAt(
    dueDate: string | null | undefined,
    dueAt: string | null | undefined,
    timeZone: string,
    existingDueAt: Date | null = null,
  ): Date | null {
    const resolved = taskDeadline(dueDate, dueAt, timeZone);
    if (!resolved) {
      return null;
    }
    if (Number.isNaN(resolved.getTime())) {
      throw new BadRequestException('Due date is invalid.');
    }
    const existingDate = existingDueAt
      ? workspaceCalendarDate(existingDueAt, timeZone)
      : null;
    assertDateNotBeforeToday(
      workspaceCalendarDate(resolved, timeZone),
      'Due date',
      timeZone,
      existingDate,
    );
    return resolved;
  }

  private assertTaskMutable(task: Task): void {
    if (task.status === TaskStatus.CANCELLED) {
      throw new ConflictException('Cancelled tasks cannot be modified');
    }
  }

  private isAllowedTransition(from: TaskStatus, to: TaskStatus): boolean {
    if (from === TaskStatus.BACKLOG) {
      return to === TaskStatus.TODO || to === TaskStatus.CANCELLED;
    }

    if (from === TaskStatus.TODO) {
      return (
        to === TaskStatus.READY ||
        to === TaskStatus.BACKLOG ||
        to === TaskStatus.CANCELLED
      );
    }

    if (from === TaskStatus.READY) {
      return (
        to === TaskStatus.TODO ||
        to === TaskStatus.IN_PROGRESS ||
        to === TaskStatus.CANCELLED
      );
    }

    if (from === TaskStatus.IN_PROGRESS) {
      return (
        to === TaskStatus.REVIEW ||
        to === TaskStatus.CANCELLED ||
        to === TaskStatus.READY
      );
    }

    if (from === TaskStatus.REVIEW) {
      return (
        to === TaskStatus.IN_PROGRESS ||
        to === TaskStatus.DONE ||
        to === TaskStatus.CANCELLED
      );
    }
    if (from === TaskStatus.DONE) {
      return to === TaskStatus.REVIEW;
    }
    return false;
  }

  private async recordTaskActivity(
    workspaceId: string,
    actorId: string,
    taskId: string,
    actionType: Parameters<ActivitiesService['create']>[0]['actionType'],
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.activitiesService.create({
        workspaceId,
        actorUserId: actorId,
        actionType,
        resourceType: 'task',
        resourceId: taskId,
        metadata,
      });
    } catch (error) {
      this.logger.error(
        `Could not create ${actionType} activity for task ${taskId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
