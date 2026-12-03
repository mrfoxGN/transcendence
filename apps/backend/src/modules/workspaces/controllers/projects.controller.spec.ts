import { ValidationPipe } from '@nestjs/common';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ProjectsService } from '../services/projects.service';
import { ProjectsController } from './projects.controller';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

describe('Projects endpoints', () => {
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const projectId = '33333333-3333-4333-8333-333333333333';
  const milestoneId = '44444444-4444-4444-8444-444444444444';
  const taskId = '55555555-5555-4555-8555-555555555555';
  const path = `/workspaces/${workspaceId}/projects`;
  const project = { name: 'Backend', status: 'active' };
  const milestone = { name: 'First release', targetDate: '2027-01-15' };
  const projects = {
    list: jest.fn().mockResolvedValue([]),
    saveProject: jest.fn().mockResolvedValue({ id: projectId }),
    linkTask: jest.fn().mockResolvedValue(undefined),
    removeProject: jest.fn().mockResolvedValue(undefined),
    saveMilestone: jest.fn().mockResolvedValue({ id: milestoneId }),
    removeMilestone: jest.fn().mockResolvedValue(undefined),
  };
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProjectsController],
      providers: [{ provide: ProjectsService, useValue: projects }],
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

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => {
    await app.close();
  });

  it('lists projects for the authenticated workspace user', async () => {
    await request(server).get(path).expect(200, []);
    expect(projects.list).toHaveBeenCalledWith(workspaceId, userId);
  });

  it('creates and updates a workspace project', async () => {
    await request(server)
      .post(path)
      .send(project)
      .expect(201, { id: projectId });
    await request(server)
      .put(`${path}/${projectId}`)
      .send(project)
      .expect(200, { id: projectId });

    expect(projects.saveProject).toHaveBeenNthCalledWith(
      1,
      workspaceId,
      userId,
      project,
    );
    expect(projects.saveProject).toHaveBeenNthCalledWith(
      2,
      workspaceId,
      userId,
      project,
      projectId,
    );
  });

  it('rejects invalid project statuses before saving', async () => {
    await request(server)
      .post(path)
      .send({ ...project, status: 'invalid' })
      .expect(400);
    expect(projects.saveProject).not.toHaveBeenCalled();
  });

  it('links a task to a project and milestone', async () => {
    const link = { projectId, milestoneId };
    await request(server)
      .put(`${path}/task-links/${taskId}`)
      .send(link)
      .expect(204);
    expect(projects.linkTask).toHaveBeenCalledWith(
      workspaceId,
      userId,
      taskId,
      link,
    );
  });

  it('creates, updates and removes milestones', async () => {
    const milestonesPath = `${path}/${projectId}/milestones`;
    await request(server)
      .post(milestonesPath)
      .send(milestone)
      .expect(201, { id: milestoneId });
    await request(server)
      .put(`${milestonesPath}/${milestoneId}`)
      .send(milestone)
      .expect(200, { id: milestoneId });
    await request(server)
      .delete(`${milestonesPath}/${milestoneId}`)
      .expect(204);

    expect(projects.saveMilestone).toHaveBeenNthCalledWith(
      1,
      workspaceId,
      userId,
      projectId,
      milestone,
    );
    expect(projects.saveMilestone).toHaveBeenNthCalledWith(
      2,
      workspaceId,
      userId,
      projectId,
      milestone,
      milestoneId,
    );
    expect(projects.removeMilestone).toHaveBeenCalledWith(
      workspaceId,
      userId,
      projectId,
      milestoneId,
    );
  });

  it('removes a project', async () => {
    await request(server).delete(`${path}/${projectId}`).expect(204);
    expect(projects.removeProject).toHaveBeenCalledWith(
      workspaceId,
      userId,
      projectId,
    );
  });
});
