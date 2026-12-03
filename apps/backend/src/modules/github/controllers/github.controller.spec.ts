import { ValidationPipe } from '@nestjs/common';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { GitHubOAuthService } from '../services/github-oauth.service';
import { GitHubSyncService } from '../services/github-sync.service';
import { GitHubService } from '../services/github.service';
import { GitHubController } from './github.controller';
import { WorkspaceGitHubController } from './workspace-github.controller';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

jest.mock('../services/github-oauth.service', () => ({
  GitHubOAuthService: class GitHubOAuthService {},
}));
jest.mock('../services/github-sync.service', () => ({
  GitHubSyncService: class GitHubSyncService {},
}));
jest.mock('../services/github.service', () => ({
  GitHubService: class GitHubService {},
}));

describe('GitHub endpoints', () => {
  const workspaceId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const path = `/workspaces/${workspaceId}/github`;
  const oauth = { begin: jest.fn(), complete: jest.fn() };
  const github = {
    listAvailableRepositories: jest.fn(),
    getWorkspaceRepository: jest.fn(),
    connectPublicRepository: jest.fn(),
    disconnectRepository: jest.fn(),
    listWorkspaceCommits: jest.fn(),
    listWorkspaceCollaborators: jest.fn(),
    listWorkspaceContributors: jest.fn(),
    listWorkspaceBranches: jest.fn(),
    getDailyCommitStatistics: jest.fn(),
  };
  const sync = { syncRepository: jest.fn() };
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [GitHubController, WorkspaceGitHubController],
      providers: [
        { provide: GitHubOAuthService, useValue: oauth },
        { provide: GitHubService, useValue: github },
        { provide: GitHubSyncService, useValue: sync },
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

  beforeEach(() => jest.resetAllMocks());

  afterAll(async () => {
    await app.close();
  });

  it('starts OAuth for the authenticated workspace user', async () => {
    const result = { authorizationUrl: 'https://example.test/oauth' };
    oauth.begin.mockResolvedValue(result);
    await request(server)
      .get('/github/connect')
      .query({ workspaceId })
      .expect(200, result);
    expect(oauth.begin).toHaveBeenCalledWith(workspaceId, userId);
  });

  it('redirects the OAuth callback with the setup session in the fragment', async () => {
    const previous = process.env.GITHUB_OAUTH_FRONTEND_URL;
    process.env.GITHUB_OAUTH_FRONTEND_URL = 'https://frontend.example.test';
    try {
      oauth.complete.mockResolvedValue({
        workspaceId,
        setupSessionId: 'setup+123',
      });

      await request(server)
        .get('/github/callback')
        .query({ code: 'oauth-code', state: 'oauth-state' })
        .expect('Cache-Control', 'no-store')
        .expect('Referrer-Policy', 'no-referrer')
        .expect(
          'Location',
          `https://frontend.example.test/workspaces/${workspaceId}?page=github#github-setup=setup%2B123`,
        )
        .expect(303);
      expect(oauth.complete).toHaveBeenCalledWith('oauth-code', 'oauth-state');
    } finally {
      if (previous === undefined) delete process.env.GITHUB_OAUTH_FRONTEND_URL;
      else process.env.GITHUB_OAUTH_FRONTEND_URL = previous;
    }
  });

  it('lists available repositories for the supplied setup session', async () => {
    github.listAvailableRepositories.mockResolvedValue([]);
    await request(server)
      .post('/github/available-repositories')
      .send({ workspaceId, setupSessionId: 'setup-123' })
      .expect(201, []);
    expect(github.listAvailableRepositories).toHaveBeenCalledWith(
      workspaceId,
      userId,
      'setup-123',
    );
  });

  it('returns 204 when the workspace has no repository', async () => {
    github.getWorkspaceRepository.mockResolvedValue(null);
    await request(server).get(`${path}/repository`).expect(204);
    expect(github.getWorkspaceRepository).toHaveBeenCalledWith(
      workspaceId,
      userId,
    );
  });

  it('connects, syncs, and disconnects a workspace repository', async () => {
    github.connectPublicRepository.mockResolvedValue({ id: 'repository-1' });
    sync.syncRepository.mockResolvedValue({ imported: 2 });

    await request(server)
      .post(`${path}/repository`)
      .send({ setupSessionId: 'setup-123', githubRepositoryId: '123' })
      .expect(201, { id: 'repository-1' });
    await request(server).post(`${path}/sync`).expect(201, { imported: 2 });
    await request(server).delete(`${path}/repository`).expect(200);

    expect(github.connectPublicRepository).toHaveBeenCalledWith(
      workspaceId,
      userId,
      'setup-123',
      '123',
    );
    expect(sync.syncRepository).toHaveBeenCalledWith(workspaceId, userId);
    expect(github.disconnectRepository).toHaveBeenCalledWith(
      workspaceId,
      userId,
    );
  });

  it('passes numeric pagination to the commits service', async () => {
    github.listWorkspaceCommits.mockResolvedValue([]);
    await request(server)
      .get(`${path}/commits`)
      .query({ page: '2', limit: '10' })
      .expect(200, []);
    expect(github.listWorkspaceCommits).toHaveBeenCalledWith(
      workspaceId,
      userId,
      2,
      10,
    );
  });

  it.each([
    ['collaborators', 'listWorkspaceCollaborators'],
    ['contributors', 'listWorkspaceContributors'],
    ['branches', 'listWorkspaceBranches'],
    ['statistics/commits', 'getDailyCommitStatistics'],
  ] as const)(
    'scopes %s to the workspace and current user',
    async (route, method) => {
      github[method].mockResolvedValue([]);
      await request(server).get(`${path}/${route}`).expect(200, []);
      expect(github[method]).toHaveBeenCalledWith(workspaceId, userId);
    },
  );
});
