import { UsersModule } from '../users/users.module';
import { ActivitiesModule } from '../activities/activities.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { GitHubController } from './controllers/github.controller';
import { WorkspaceGitHubController } from './controllers/workspace-github.controller';
import { Repository } from './entities/repository.entity';
import { RepositoryCommit } from './entities/repository-commit.entity';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { GitHubApiService } from './services/github-api.service';
import { GitHubOAuthService } from './services/github-oauth.service';
import { GitHubTokenCryptoService } from './services/github-token-crypto.service';
import { GitHubService } from './services/github.service';
import { GitHubSyncService } from './services/github-sync.service';

@Module({
  imports: [
    WorkspacesModule,
    UsersModule,
    ActivitiesModule,
    TypeOrmModule.forFeature([
      Repository,
      RepositoryCommit,
    ]),
  ],
  controllers: [GitHubController, WorkspaceGitHubController],
  providers: [
    GitHubTokenCryptoService,
    GitHubService,
    GitHubApiService,
    GitHubOAuthService,
    GitHubSyncService,
  ],
  exports: [GitHubService],
})
export class GitHubModule {}
