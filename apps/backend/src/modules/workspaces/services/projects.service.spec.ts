import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { TaskStatus } from '../../../database/enums/database.enums';

jest.mock('./workspaces.service', () => ({
  WorkspacesService: class WorkspacesService {},
}));

import { defaultWorkspaceTimeZone } from '../workspace-policy';
import { ProjectsService } from './projects.service';
import type { WorkspacesService } from './workspaces.service';

const workspaceId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const projectId = '33333333-3333-4333-8333-333333333333';
const milestoneId = '44444444-4444-4444-8444-444444444444';
const workspaceOwnerId = '55555555-5555-4555-8555-555555555555';

describe('ProjectsService', () => {
  let service: ProjectsService;
  let manager: { query: jest.Mock; getRepository: jest.Mock };
  let workspaces: { lockWritableWorkspaceForMember: jest.Mock };

  beforeEach(() => {
    manager = {
      query: jest.fn().mockResolvedValue([]),
      getRepository: jest.fn(),
    };
    workspaces = {
      lockWritableWorkspaceForMember: jest.fn().mockResolvedValue({
        id: workspaceId,
        ownerId: workspaceOwnerId,
        reportingTimeZone: defaultWorkspaceTimeZone,
        archivedAt: null,
      }),
    };
    const dataSource = {
      transaction: jest.fn((run: (tx: typeof manager) => Promise<unknown>) =>
        run(manager),
      ),
    } as unknown as DataSource;

    service = new ProjectsService(
      dataSource,
      workspaces as unknown as WorkspacesService,
    );
  });

  const project = { name: 'Release', status: 'planned' } as const;

  describe('task linking', () => {
    const taskId = 'task-id';
    const targetProjectId = 'target-project-id';
    const currentLink = { projectId, milestoneId: null };

    beforeEach(() => {
      manager.getRepository.mockReturnValue({
        findOne: jest.fn().mockResolvedValue({ status: TaskStatus.READY }),
      });
    });

    it('allows the destination project owner to link an ungrouped task', async () => {
      manager.query
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ ownerId: userId }]);

      await service.linkTask(workspaceId, userId, taskId, { projectId });

      expect(manager.query).toHaveBeenLastCalledWith(
        expect.stringContaining('INSERT INTO project_task_links'),
        [taskId, projectId, null, projectId, null],
      );
    });

    it('rejects linking an ungrouped task to a project the member does not own', async () => {
      manager.query
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ ownerId: workspaceOwnerId }]);

      await expect(
        service.linkTask(workspaceId, userId, taskId, { projectId }),
      ).rejects.toThrow(ForbiddenException);
      expect(manager.query).toHaveBeenCalledTimes(2);
    });

    it.each([null, targetProjectId])(
      'rejects leaving a project the member does not own for %s',
      async (projectId) => {
        manager.query
          .mockResolvedValueOnce([currentLink])
          .mockResolvedValueOnce([{ ownerId: workspaceOwnerId }]);

        await expect(
          service.linkTask(workspaceId, userId, taskId, { projectId }),
        ).rejects.toThrow(ForbiddenException);
        expect(manager.query).toHaveBeenCalledTimes(2);
      },
    );

    it('checks destination ownership when moving a link out of an owned project', async () => {
      manager.query
        .mockResolvedValueOnce([currentLink])
        .mockResolvedValueOnce([{ ownerId: userId }])
        .mockResolvedValueOnce([{ ownerId: workspaceOwnerId }]);

      await expect(
        service.linkTask(workspaceId, userId, taskId, {
          projectId: targetProjectId,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(manager.query).toHaveBeenCalledTimes(3);
    });
  });

  it('lets a member create a project with themselves as owner', async () => {
    const findOneBy = jest.fn().mockResolvedValue({ id: 'membership-id' });
    manager.getRepository.mockReturnValue({ findOneBy });

    await service.saveProject(workspaceId, userId, {
      ...project,
      ownerId: userId,
    });

    expect(findOneBy).toHaveBeenCalledWith({ workspaceId, userId });
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT'),
      [
        project.name,
        null,
        project.status,
        'membership-id',
        expect.any(String),
        workspaceId,
      ],
    );
  });

  it('rejects a member assigning ownership to someone else at creation', async () => {
    await expect(
      service.saveProject(workspaceId, userId, {
        ...project,
        ownerId: workspaceOwnerId,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(manager.query).not.toHaveBeenCalled();
  });

  it('lets a project owner step down', async () => {
    manager.query.mockResolvedValueOnce([
      { ownerId: userId, targetDate: null },
    ]);

    await service.saveProject(
      workspaceId,
      userId,
      { ...project, ownerId: null },
      projectId,
    );

    expect(manager.query).toHaveBeenLastCalledWith(
      expect.stringContaining('UPDATE'),
      [project.name, null, project.status, null, projectId],
    );
  });

  it('lets a member claim an ownerless project for themselves', async () => {
    const findOneBy = jest.fn().mockResolvedValue({ id: 'membership-id' });
    manager.getRepository.mockReturnValue({ findOneBy });
    manager.query.mockResolvedValueOnce([{ ownerId: null, targetDate: null }]);

    await service.saveProject(
      workspaceId,
      userId,
      { ...project, ownerId: userId },
      projectId,
    );

    expect(findOneBy).toHaveBeenCalledWith({ workspaceId, userId });
    expect(manager.query).toHaveBeenLastCalledWith(
      expect.stringContaining('UPDATE'),
      [project.name, null, project.status, 'membership-id', projectId],
    );
  });

  it('rejects claiming a project that already has an owner', async () => {
    manager.query.mockResolvedValueOnce([
      { ownerId: workspaceOwnerId, targetDate: null },
    ]);

    await expect(
      service.saveProject(
        workspaceId,
        userId,
        { ...project, ownerId: userId },
        projectId,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('rejects a project owner transferring ownership', async () => {
    manager.query.mockResolvedValue([{ ownerId: userId, targetDate: null }]);

    await expect(
      service.saveProject(
        workspaceId,
        userId,
        { ...project, ownerId: workspaceOwnerId },
        projectId,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it.each([userId, workspaceOwnerId])(
    'lets owner %s delete the project',
    async (actorId) => {
      manager.query.mockResolvedValueOnce([
        { ownerId: userId, targetDate: null },
      ]);

      await service.removeProject(workspaceId, actorId, projectId);

      expect(manager.query).toHaveBeenLastCalledWith(
        expect.stringContaining('DELETE FROM workspace_projects'),
        [projectId],
      );
    },
  );

  it('rejects deleting a project owned by someone else', async () => {
    manager.query.mockResolvedValueOnce([
      { ownerId: workspaceOwnerId, targetDate: null },
    ]);

    await expect(
      service.removeProject(workspaceId, userId, projectId),
    ).rejects.toThrow(ForbiddenException);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('rejects a regular member managing an ownerless project or its milestones', async () => {
    manager.query.mockResolvedValue([{ ownerId: null, targetDate: null }]);

    await expect(
      service.saveProject(workspaceId, userId, project, projectId),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.saveMilestone(workspaceId, userId, projectId, {
        name: 'Release',
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.removeMilestone(workspaceId, userId, projectId, milestoneId),
    ).rejects.toThrow(ForbiddenException);
    expect(manager.query).toHaveBeenCalledTimes(3);
  });

  it('rejects a past targetDate when creating a project or milestone', async () => {
    await expect(
      service.saveProject(workspaceId, userId, {
        name: 'Legacy project',
        status: 'planned',
        targetDate: '1990-01-01',
      }),
    ).rejects.toThrow(BadRequestException);

    manager.query.mockResolvedValueOnce([
      { ownerId: userId, targetDate: null },
    ]);
    await expect(
      service.saveMilestone(workspaceId, userId, projectId, {
        name: 'Legacy milestone',
        targetDate: '1990-01-01',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects changing a milestone targetDate to a past date', async () => {
    manager.query
      .mockResolvedValueOnce([{ ownerId: userId, targetDate: null }])
      .mockResolvedValueOnce([{ id: milestoneId, targetDate: '2099-05-01' }]);

    await expect(
      service.saveMilestone(
        workspaceId,
        userId,
        projectId,
        {
          name: 'Release',
          targetDate: '1990-01-01',
        },
        milestoneId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows keeping an unchanged past milestone targetDate or setting a future date', async () => {
    manager.query
      .mockResolvedValueOnce([{ ownerId: userId, targetDate: null }])
      .mockResolvedValueOnce([{ id: milestoneId, targetDate: '1990-01-01' }])
      .mockResolvedValueOnce([]);

    await expect(
      service.saveMilestone(
        workspaceId,
        userId,
        projectId,
        {
          name: 'Renamed milestone',
          targetDate: '1990-01-01',
        },
        milestoneId,
      ),
    ).resolves.toEqual({ id: milestoneId });

    manager.query
      .mockResolvedValueOnce([{ ownerId: userId, targetDate: null }])
      .mockResolvedValueOnce([]);

    await expect(
      service.saveMilestone(workspaceId, userId, projectId, {
        name: 'Future milestone',
        targetDate: '2099-06-01',
      }),
    ).resolves.toEqual({ id: expect.any(String) as unknown });
  });
});
