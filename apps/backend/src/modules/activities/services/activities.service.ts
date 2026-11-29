import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import {
  And,
  FindOptionsWhere,
  LessThan,
  MoreThanOrEqual,
  Raw,
  Repository,
  In,
} from 'typeorm';
import { ActivityResponseDto } from '../dto/activity-response.dto';
import { ListActivitiesDto } from '../dto/list-activities.dto';
import { Activity } from '../entities/activity.entity';
import { User } from '../../users/entities/user.entity';

const categoryPrefixes = {
  tasks: 'TASK',
  files: 'FILE',
  members: 'MEMBER',
  notes: 'NOTE',
  board: 'BOARD',
  github: 'GITHUB',
};
const resourceTables = {
  task: 'tasks',
  workspace_file: 'workspace_files',
  note: 'notes',
} as const;

export interface CreateActivityInput {
  workspaceId: string;
  actorUserId?: string | null;
  actionType: string;
  resourceType?: string | null;
  resourceId?: string | null;
  metadata?: unknown;
}

export function activityEntry(input: CreateActivityInput) {
  return {
    id: randomUUID(),
    workspaceId: input.workspaceId,
    actorUserId: input.actorUserId ?? null,
    actionType: input.actionType,
    resourceType: input.resourceType ?? null,
    resourceId: input.resourceId ?? null,
    metadata: input.metadata ?? null,
    createdAt: new Date(),
  };
}

export async function recordActivity(
  service: ActivitiesService,
  input: CreateActivityInput,
) {
  try {
    await service.create(input);
  } catch (error) {
    new Logger(ActivitiesService.name).error(
      'Could not record ' + input.actionType,
      error instanceof Error ? error.stack : undefined,
    );
  }
}

@Injectable()
export class ActivitiesService {
  constructor(
    @InjectRepository(Activity)
    private readonly activitiesRepository: Repository<Activity>,
  ) {}

  async create(input: CreateActivityInput): Promise<ActivityResponseDto> {
    const activity = this.activitiesRepository.create(activityEntry(input));

    const saved = await this.activitiesRepository.save(activity);

    return this.toResponse(saved);
  }

  async findAllForWorkspace(
    workspaceId: string,
    query: ListActivitiesDto,
  ): Promise<ActivityResponseDto[]> {
    const limit = query.limit ?? 20;
    const activities = await this.findActivities(workspaceId, query, limit);
    return this.buildResponses(workspaceId, activities);
  }

  async findPageForWorkspace(
    workspaceId: string,
    query: ListActivitiesDto,
    audit = false,
  ): Promise<{ items: ActivityResponseDto[]; hasNext: boolean }> {
    const limit = query.limit ?? 20;
    // Fetch one extra row to see whether there is another page.
    const activities = await this.findActivities(
      workspaceId,
      query,
      limit + 1,
      audit,
    );

    return {
      items: await this.buildResponses(workspaceId, activities.slice(0, limit)),
      hasNext: activities.length > limit,
    };
  }

  private async findActivities(
    workspaceId: string,
    query: ListActivitiesDto,
    take: number,
    audit = false,
  ): Promise<Activity[]> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Invalid page');
    }

    const where: FindOptionsWhere<Activity> = {
      workspaceId,
      actionType: this.actionTypeFilter(query.category, audit),
    };

    if (query.actorUserId) {
      where.actorUserId = query.actorUserId;
    }

    const from = query.from ? new Date(query.from) : undefined;
    const before = query.before ? new Date(query.before) : undefined;

    if (from && before) {
      if (from >= before) {
        throw new BadRequestException('The start must be before the end');
      }

      where.createdAt = And(MoreThanOrEqual(from), LessThan(before));
    } else if (from) {
      where.createdAt = MoreThanOrEqual(from);
    } else if (before) {
      where.createdAt = LessThan(before);
    }

    return this.activitiesRepository.find({
      where,
      order: {
        createdAt: 'DESC',
        id: 'DESC',
      },
      skip,
      take,
    });
  }

  private actionTypeFilter(
    category: ListActivitiesDto['category'],
    audit: boolean,
  ) {
    // MEMBER_REMOVED is the action stored by older versions for member removals.
    if (audit) {
      return Raw(
        (column) =>
          `(${column} LIKE :activityPrefix ESCAPE '!' OR ${column} = 'MEMBER_REMOVED')`,
        { activityPrefix: 'AUDIT!_%' },
      );
    }

    const operator = category ? 'LIKE' : 'NOT LIKE';
    const prefix = category ? categoryPrefixes[category] : 'AUDIT';

    return Raw(
      (column) =>
        `(${column} ${operator} :activityPrefix ESCAPE '!' AND ${column} <> 'MEMBER_REMOVED')`,
      { activityPrefix: prefix + '!_%' },
    );
  }

  private async buildResponses(
    workspaceId: string,
    activities: Activity[],
  ): Promise<ActivityResponseDto[]> {
    const responses = activities.map((activity) => this.toResponse(activity));

    await this.addResourceStates(workspaceId, responses);
    await this.addUserNames(responses);

    return responses;
  }

  private async addResourceStates(
    workspaceId: string,
    responses: ActivityResponseDto[],
  ): Promise<void> {
    for (const activity of responses) {
      if (!activity.resourceId) {
        continue;
      }
      let tableName: string;

      if (activity.resourceType === 'task') {
        tableName = 'tasks';
      } else if (activity.resourceType === 'workspace_file') {
        tableName = 'workspace_files';
      } else if (activity.resourceType === 'note') {
        tableName = 'notes';
      } else {
        continue;
      }

      const rows: { id: string }[] =
        await this.activitiesRepository.manager.query(
          `SELECT id FROM ${tableName}
          WHERE workspace_id = ?
            AND id = ?
            AND deleted_at IS NULL
          LIMIT 1`,
          [workspaceId, activity.resourceId],
        );

      if (rows.length > 0) {
        activity.resourceState = 'available';
      } else {
        activity.resourceState = 'deleted';
      }
    }
  }

  private async addUserNames(responses: ActivityResponseDto[]): Promise<void> {
    const userIds: string[] = [];

    // 1. Collect the IDs of users involved in activities.
    for (const activity of responses) {
      const actorId = activity.actorUserId;
      const subjectId = this.getSubjectUserId(activity);

      if (actorId && !userIds.includes(actorId)) {
        userIds.push(actorId);
      }

      if (subjectId && !userIds.includes(subjectId)) {
        userIds.push(subjectId);
      }
    }

    // No users to look up.
    if (userIds.length === 0) {
      return;
    }

    // 2. Retrieve all relevant users with one database query.
    const users = await this.activitiesRepository.manager.find(User, {
      select: {
        id: true,
        username: true,
      },
      where: {
        id: In(userIds),
      },
    });

    // 3. Add usernames to each activity.
    for (const activity of responses) {
      const actor = users.find((user) => user.id === activity.actorUserId);

      if (actor) {
        activity.actorName = actor.username;
      }

      const subjectId = this.getSubjectUserId(activity);

      if (subjectId) {
        const subject = users.find((user) => user.id === subjectId);

        if (subject) {
          activity.subjectName = subject.username;
        }
      }
    }
  }

  private getSubjectUserId(activity: ActivityResponseDto): string | undefined {
    const metadata = activity.metadata as {
      assigneeId?: unknown;
      memberUserId?: unknown;
    } | null;
    const userId = metadata?.assigneeId ?? metadata?.memberUserId;

    return typeof userId === 'string' ? userId : undefined;
  }

  private toResponse(activity: Activity): ActivityResponseDto {
    return {
      id: activity.id,
      workspaceId: activity.workspaceId,
      actorUserId: activity.actorUserId,
      actionType: activity.actionType,
      resourceType: activity.resourceType,
      resourceId: activity.resourceId,
      metadata: activity.metadata,
      createdAt: activity.createdAt,
    };
  }
}
