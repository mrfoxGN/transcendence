import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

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

describe('ProjectsService target date validation', () => {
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

  it('rejects a past targetDate when creating a project or milestone', async () => {
    await expect(
      service.saveProject(workspaceId, userId, {
        name: 'Legacy project',
        status: 'planned',
        targetDate: '1990-01-01',
      }),
    ).rejects.toThrow(BadRequestException);

    manager.query.mockResolvedValueOnce([{ id: projectId, targetDate: null }]);
    await expect(
      service.saveMilestone(workspaceId, userId, projectId, {
        name: 'Legacy milestone',
        targetDate: '1990-01-01',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects changing a milestone targetDate to a past date', async () => {
    manager.query
      .mockResolvedValueOnce([{ id: projectId, targetDate: null }])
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
      .mockResolvedValueOnce([{ id: projectId, targetDate: null }])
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
      .mockResolvedValueOnce([{ id: projectId, targetDate: null }])
      .mockResolvedValueOnce([]);

    await expect(
      service.saveMilestone(workspaceId, userId, projectId, {
        name: 'Future milestone',
        targetDate: '2099-06-01',
      }),
    ).resolves.toEqual({ id: expect.any(String) as unknown });
  });
});
