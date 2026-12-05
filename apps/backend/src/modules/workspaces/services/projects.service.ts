import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';
import { DataSource, IsNull, type EntityManager } from 'typeorm';

import { TaskStatus } from '../../../database/enums/database.enums';
import { deliverWorkspaceNotifications } from '../../notifications/notification-events';
import { Task } from '../../tasks/entities/task.entity';

import type {
  MilestoneDto,
  ProjectDto,
  ProjectStatus,
  TaskProjectDto,
} from '../dto/project.dto';

import { Workspace } from '../entities/workspace.entity';
import { WorkspaceMembership } from '../entities/workspace-membership.entity';
import {
  assertDateNotBeforeToday,
  defaultWorkspaceTimeZone,
} from '../workspace-policy';
import { WorkspacesService } from './workspaces.service';

type ProjectRow = {
  id: string;
  name: string;
  ownerId: string | null;
  targetDate: string | null;
  status: ProjectStatus;
};

type MilestoneRow = {
  id: string;
  projectId: string;
  name: string;
  targetDate: string | null;
};

type LinkedTask = {
  id: string;
  taskNumber: number;
  title: string;
  status: TaskStatus;
  projectId: string;
  milestoneId: string | null;
};

type Progress = {
  done: number;
  total: number;
};

type Milestone = MilestoneRow & {
  progress: Progress;
};

type Project = ProjectRow & {
  milestones: Milestone[];
  tasks: LinkedTask[];
  progress: Progress;
};

function countTask(progress: Progress, status: TaskStatus): void {
  if (status === TaskStatus.CANCELLED) {
    return;
  }

  progress.total++;

  if (status === TaskStatus.DONE) {
    progress.done++;
  }
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly workspaces: WorkspacesService,
  ) {}

  async list(workspaceId: string, userId: string): Promise<Project[]> {
    await this.workspaces.findOneForUser(workspaceId, userId);

    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<ProjectRow[]>(
        `
          SELECT
            p.id,
            p.name,
            m.user_id AS ownerId,
            DATE_FORMAT(p.target_date, '%Y-%m-%d') AS targetDate,
            p.status
          FROM workspace_projects p
          LEFT JOIN workspace_memberships m
            ON m.id = p.owner_membership_id
          WHERE p.workspace_id = ?
          ORDER BY p.created_at DESC, p.id
        `,
        [workspaceId],
      );

      if (!rows.length) {
        return [];
      }

      const projects = new Map<string, Project>(
        rows.map((row) => [
          row.id,
          {
            ...row,
            milestones: [],
            tasks: [],
            progress: {
              done: 0,
              total: 0,
            },
          },
        ]),
      );

      const milestones = new Map<string, Milestone>();

      const milestoneRows = await manager.query<MilestoneRow[]>(
        `
          SELECT
            m.id,
            m.project_id AS projectId,
            m.name,
            DATE_FORMAT(m.target_date, '%Y-%m-%d') AS targetDate
          FROM project_milestones m
          INNER JOIN workspace_projects p
            ON p.id = m.project_id
          WHERE p.workspace_id = ?
          ORDER BY
            m.target_date IS NULL,
            m.target_date,
            m.created_at,
            m.id
        `,
        [workspaceId],
      );

      for (const row of milestoneRows) {
        const milestone: Milestone = {
          ...row,
          progress: {
            done: 0,
            total: 0,
          },
        };

        milestones.set(row.id, milestone);
        projects.get(row.projectId)?.milestones.push(milestone);
      }

      const tasks = await manager.query<LinkedTask[]>(
        `
          SELECT
            t.id,
            t.task_number AS taskNumber,
            t.title,
            t.status,
            l.project_id AS projectId,
            l.milestone_id AS milestoneId
          FROM project_task_links l
          INNER JOIN workspace_projects p
            ON p.id = l.project_id
          INNER JOIN tasks t
            ON t.id = l.task_id
            AND t.workspace_id = p.workspace_id
          WHERE
            p.workspace_id = ?
            AND t.deleted_at IS NULL
          ORDER BY t.task_number, t.id
        `,
        [workspaceId],
      );

      for (const task of tasks) {
        const project = projects.get(task.projectId);

        if (!project) {
          continue;
        }

        project.tasks.push(task);
        countTask(project.progress, task.status);

        const milestone = task.milestoneId
          ? milestones.get(task.milestoneId)
          : undefined;

        if (milestone) {
          countTask(milestone.progress, task.status);
        }
      }

      return Array.from(projects.values());
    });
  }

  private write<T>(
    workspaceId: string,
    userId: string,
    action: (manager: EntityManager, workspace: Workspace) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      const workspace = await this.workspaces.lockWritableWorkspaceForMember(
        manager,
        workspaceId,
        userId,
      );

      return action(manager, workspace);
    });
  }

  private async requireProject(
    manager: EntityManager,
    workspaceId: string,
    projectId: string,
  ): Promise<Pick<ProjectRow, 'ownerId' | 'targetDate'>> {
    const rows = await manager.query<
      Pick<ProjectRow, 'ownerId' | 'targetDate'>[]
    >(
      `
        SELECT
          m.user_id AS ownerId,
          DATE_FORMAT(p.target_date, '%Y-%m-%d') AS targetDate
        FROM workspace_projects p
        LEFT JOIN workspace_memberships m ON m.id = p.owner_membership_id
        WHERE p.id = ? AND p.workspace_id = ?
      `,
      [projectId, workspaceId],
    );

    if (!rows.length) {
      throw new NotFoundException('Project not found.');
    }

    return rows[0];
  }

  private assertCanManageProject(
    workspace: Workspace,
    project: Pick<ProjectRow, 'ownerId'>,
    userId: string,
  ): void {
    if (workspace.ownerId !== userId && project.ownerId !== userId) {
      throw new ForbiddenException(
        'Only the project owner or workspace owner can manage this project.',
      );
    }
  }

  private async requireMilestone(
    manager: EntityManager,
    projectId: string,
    milestoneId: string,
  ): Promise<{ targetDate: string | null }> {
    const rows = await manager.query<
      { id: string; targetDate: string | null }[]
    >(
      `
        SELECT
          id,
          DATE_FORMAT(target_date, '%Y-%m-%d') AS targetDate
        FROM project_milestones
        WHERE id = ? AND project_id = ?
      `,
      [milestoneId, projectId],
    );

    if (!rows.length) {
      throw new NotFoundException('Milestone not found in this project.');
    }

    return rows[0];
  }

  saveProject(
    workspaceId: string,
    userId: string,
    dto: ProjectDto,
    projectId?: string,
  ): Promise<{ id: string }> {
    return this.write(workspaceId, userId, async (manager, workspace) => {
      const existing = projectId
        ? await this.requireProject(manager, workspaceId, projectId)
        : null;

      const claimingProject =
        existing?.ownerId === null && dto.ownerId === userId;
      if (existing && !claimingProject) {
        this.assertCanManageProject(workspace, existing, userId);
      }

      const ownerId =
        dto.ownerId === undefined ? (existing?.ownerId ?? null) : dto.ownerId;
      if (workspace.ownerId !== userId && ownerId && ownerId !== userId) {
        throw new ForbiddenException(
          'Only the workspace owner can assign project ownership to another member.',
        );
      }

      assertDateNotBeforeToday(
        dto.targetDate,
        'Target date',
        workspace.reportingTimeZone ?? defaultWorkspaceTimeZone,
        existing?.targetDate ?? null,
      );

      const owner = ownerId
        ? await manager.getRepository(WorkspaceMembership).findOneBy({
            workspaceId,
            userId: ownerId,
          })
        : null;

      if (ownerId && !owner) {
        throw new BadRequestException(
          'Choose a workspace member as the project owner.',
        );
      }

      const id = projectId ?? randomUUID();
      const name = dto.name.trim();

      const values = [
        name,
        dto.targetDate ?? null,
        dto.status,
        owner?.id ?? null,
      ];

      if (projectId) {
        await manager.query(
          `
            UPDATE workspace_projects
            SET
              name = ?,
              target_date = ?,
              status = ?,
              owner_membership_id = ?
            WHERE id = ?
          `,
          [...values, id],
        );
      } else {
        await manager.query(
          `
            INSERT INTO workspace_projects (
              name,
              target_date,
              status,
              owner_membership_id,
              id,
              workspace_id
            )
            VALUES (?, ?, ?, ?, ?, ?)
          `,
          [...values, id, workspaceId],
        );

        await deliverWorkspaceNotifications(manager, {
          eventId: `project-created:${id}`,
          type: 'PROJECT_CREATED',
          workspaceId,
          actorId: userId,
          resourceType: 'project',
          resourceId: id,
          message: `Project created: ${name}`,
        });
      }

      return { id };
    });
  }

  removeProject(
    workspaceId: string,
    userId: string,
    projectId: string,
  ): Promise<void> {
    return this.write(workspaceId, userId, async (manager, workspace) => {
      const project = await this.requireProject(
        manager,
        workspaceId,
        projectId,
      );
      this.assertCanManageProject(workspace, project, userId);

      await manager.query(
        `
          DELETE FROM workspace_projects
          WHERE id = ?
        `,
        [projectId],
      );
    });
  }

  saveMilestone(
    workspaceId: string,
    userId: string,
    projectId: string,
    dto: MilestoneDto,
    milestoneId?: string,
  ): Promise<{ id: string }> {
    return this.write(workspaceId, userId, async (manager, workspace) => {
      const project = await this.requireProject(
        manager,
        workspaceId,
        projectId,
      );
      this.assertCanManageProject(workspace, project, userId);

      const existing = milestoneId
        ? await this.requireMilestone(manager, projectId, milestoneId)
        : null;

      assertDateNotBeforeToday(
        dto.targetDate,
        'Target date',
        workspace.reportingTimeZone ?? defaultWorkspaceTimeZone,
        existing?.targetDate ?? null,
      );

      const id = milestoneId ?? randomUUID();

      const values = [dto.name.trim(), dto.targetDate ?? null];

      if (milestoneId) {
        await manager.query(
          `
            UPDATE project_milestones
            SET
              name = ?,
              target_date = ?
            WHERE id = ?
          `,
          [...values, id],
        );
      } else {
        await manager.query(
          `
            INSERT INTO project_milestones (
              name,
              target_date,
              id,
              project_id
            )
            VALUES (?, ?, ?, ?)
          `,
          [...values, id, projectId],
        );
      }

      return { id };
    });
  }

  removeMilestone(
    workspaceId: string,
    userId: string,
    projectId: string,
    milestoneId: string,
  ): Promise<void> {
    return this.write(workspaceId, userId, async (manager, workspace) => {
      const project = await this.requireProject(
        manager,
        workspaceId,
        projectId,
      );
      this.assertCanManageProject(workspace, project, userId);
      await this.requireMilestone(manager, projectId, milestoneId);

      await manager.query(
        `
          DELETE FROM project_milestones
          WHERE id = ?
        `,
        [milestoneId],
      );
    });
  }

  linkTask(
    workspaceId: string,
    userId: string,
    taskId: string,
    dto: TaskProjectDto,
  ): Promise<void> {
    return this.write(workspaceId, userId, async (manager, workspace) => {
      const task = await manager.getRepository(Task).findOne({
        where: {
          id: taskId,
          workspaceId,
          deletedAt: IsNull(),
        },
        lock: {
          mode: 'pessimistic_write',
        },
      });

      if (!task) {
        throw new NotFoundException('Task not found.');
      }

      if (task.status === TaskStatus.CANCELLED) {
        throw new ConflictException('Cancelled tasks cannot be modified.');
      }

      if (dto.projectId === undefined) {
        throw new BadRequestException(
          'Choose a project or explicitly unlink this task.',
        );
      }

      const [existing] = await manager.query<
        { projectId: string; milestoneId: string | null }[]
      >(
        `
          SELECT
            project_id AS projectId,
            milestone_id AS milestoneId
          FROM project_task_links
          WHERE task_id = ?
        `,
        [taskId],
      );

      if (existing && existing.projectId !== dto.projectId) {
        const current = await this.requireProject(
          manager,
          workspaceId,
          existing.projectId,
        );
        this.assertCanManageProject(workspace, current, userId);
      }

      if (!dto.projectId) {
        if (dto.milestoneId) {
          throw new BadRequestException(
            'Choose a project before adding a milestone.',
          );
        }

        if (!existing) return;

        await manager.query(
          `
            DELETE FROM project_task_links
            WHERE task_id = ?
          `,
          [taskId],
        );

        return;
      }

      const project = await this.requireProject(
        manager,
        workspaceId,
        dto.projectId,
      );
      this.assertCanManageProject(workspace, project, userId);

      if (dto.milestoneId) {
        await this.requireMilestone(manager, dto.projectId, dto.milestoneId);
      }

      if (dto.onlyUngrouped) {
        if (
          existing?.projectId === dto.projectId &&
          existing.milestoneId === (dto.milestoneId ?? null)
        ) {
          return;
        }

        if (existing) {
          throw new ConflictException(
            'This task is already linked. Open the task to change its project or milestone.',
          );
        }
      }

      await manager.query(
        `
          INSERT INTO project_task_links (
            task_id,
            project_id,
            milestone_id
          )
          VALUES (?, ?, ?)
          ON DUPLICATE KEY UPDATE
            project_id = ?,
            milestone_id = ?
        `,
        [
          taskId,
          dto.projectId,
          dto.milestoneId ?? null,
          dto.projectId,
          dto.milestoneId ?? null,
        ],
      );
    });
  }
}
