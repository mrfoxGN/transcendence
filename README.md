*This project has been created as part of the 42 curriculum by anguenda, khhihi, mbenjbar, elkharti, ntahadou.*

# DevUP

## Table of Contents

- [Description](#description)
  - [Key Features](#key-features)
- [Instructions](#instructions)
  - [Prerequisites](#prerequisites)
  - [Setup and run](#setup-and-run)
  - [Access](#access)
  - [Backup and restore](#backup-and-restore)
- [Team Information](#team-information)
- [Project Management](#project-management)
- [Technical Stack](#technical-stack)
  - [Infrastructure and DevOps](#infrastructure-and-devops)
  - [Application and data](#application-and-data)
  - [Testing and verification](#testing-and-verification)
  - [Design principles and security practices](#design-principles-and-security-practices)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Database Schema](#database-schema)
  - [Tables](#tables)
  - [Identifiers, Timestamps, and Types](#identifiers-timestamps-and-types)
- [Features List](#features-list)
- [Modules](#modules)
  - [Summary](#summary)
  - [Justification and implementation](#justification-and-implementation)
- [Individual Contributions](#individual-contributions)
- [Resources](#resources)
  - [Documentation](#documentation)
  - [How AI was used](#how-ai-was-used)

## Description

**DevUP** is a shared workspace for software development teams. It keeps planning, team communication, and development activity in one place. Teams can organize work in a backlog and Kanban board, group tasks into projects and milestones, and review progress alongside changes from a connected GitHub repository.

### Key Features

- **Workspace management:** Create a workspace, invite teammates, manage membership, and archive or restore the workspace.
- **Planning:** Organize tasks in a backlog and Kanban board, assign work, set deadlines, track blockers and dependencies, and plan milestones.
- **Collaboration:** Use workspace chat, direct messages, friendships, files, and notes.
- **Progress tracking:** Review notifications, the workspace activity feed, task analytics, and synchronized GitHub commits.
- **Account settings:** Manage profiles and avatars, verify email, recover passwords, and enable email-based two-factor authentication.

## Instructions

### Prerequisites

- Docker Engine or Docker Desktop with Docker Compose v2.24 or newer.
- GNU Make. Use Node.js 22 and npm on the host if you also want to run the application checks outside Docker.
- Free localhost ports 80, 443, and 8443.

### Setup and run

Run these commands from the submission repository root.

1. Create a private environment file without overwriting an existing one.

   ```sh
   cp -n devops/.env.example .env
   ```

2. Set `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `JWT_SECRET`, `GRAFANA_ADMIN_PASSWORD`, and `GRAFANA_SECRET_KEY` in `.env`. Keep the file private. See the [deployment guide](devops/docs/LOCAL.md) for configuration details.
3. Check the configuration, build the images, and start the services.

   ```sh
   docker compose --env-file .env -f devops/docker-compose.yml config --quiet
   make up
   make status
   ```

`make up` builds the backend and the Nginx image that contains the React frontend. The migration job reuses the backend image and applies compiled TypeORM migrations after MySQL is healthy. The API starts after migrations succeed. Use `make logs` for Nginx and API logs and `make down` to stop the stack while keeping its data volumes.

| Integration | Configuration |
|---|---|
| Account email | Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` with an authorized sender for email verification, password recovery, and two-factor codes. Workspace invitations to existing accounts appear in-app. |
| GitHub repository access | Set `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET`, and `GITHUB_TOKEN_ENCRYPTION_KEY`. Generate a 32-byte Base64 key with `openssl rand -base64 32` and retain it for stored tokens. Register the exact `GITHUB_OAUTH_CALLBACK_URL`, which the environment template sets to `https://localhost/github/callback`. The frontend origin is set separately through `GITHUB_OAUTH_FRONTEND_URL`. |

### Access

| Service | URL |
|---|---|
| DevUP | [https://localhost](https://localhost) |
| Backend liveness | [https://localhost/health](https://localhost/health) |
| Grafana | [https://localhost/grafana/](https://localhost/grafana/) |
| Gatus status page | [https://localhost:8443/](https://localhost:8443/) |

Nginx binds only to `127.0.0.1`. Port 80 redirects to HTTPS. The certificate initialization job writes a self-signed localhost certificate under `devops/nginx/certs/`. Trust the public certificate locally or verify the liveness endpoint with the certificate directly.

```sh
curl --cacert devops/nginx/certs/fullchain.pem https://localhost/health
```

Grafana uses the administrator credentials from `.env`. In DevUP, create an account and a workspace. Use a second account to try invitations, friendship, task assignment, and messaging.

### Backup and restore

The backup worker runs after migrations, takes a snapshot at startup, and repeats every 24 hours. Completed snapshots contain a MySQL archive named `mysql.tgz` and a `files/` copy of uploaded files under `backups/<timestamp>/`. Timestamped folders have seven-day local retention.

```sh
make backup
# Replace the timestamp with the name of a completed backup folder.
make restore BACKUP=YYYY-MM-DDTHH-MM-SSZ
```

Restore operates in place. Make stops the backend and scheduled backup worker, imports the database archive, copies the uploaded files, and restarts both services after success. Verify an expected account, application records, and an uploaded file. See the [backup and restore guide](devops/docs/BACKUP_AND_RESTORE.md) and [disaster recovery runbook](devops/docs/DISASTER_RECOVERY.md).

## Team Information

| 42 Login | Assigned Role | Technical Responsibility |
|---|---|---|
| anguenda | Tech Lead | Backend development |
| khhihi | Product Owner | Backend development |
| mbenjbar | Developer | Backend development |
| elkharti | Project Manager | DevOps |
| ntahadou | Developer | Frontend development |

## Project Management

- **Responsibilities.** anguenda, khhihi, and mbenjbar worked on backend domains. ntahadou owned frontend development and API integration. elkharti managed the project and handled deployment and operations.
- **Tasks.** The team split work into features and then tracked workspace improvements as numbered tickets, such as WU-09 for board placement and WU-23 for chat history and reconnect behavior. The [improvement backlog](docs/development/WORKSPACE_IMPROVEMENT_BACKLOG.md) records scope, acceptance checks, and status.
- **Git and GitHub.** Development took place on feature and contributor branches before integration. The history includes `anass/github-integration`, `khaled_v2`, `mbenjbar---V2`, `frontend` and `devops-production-ci`. The repository’s pull request template records what changed and how it was checked.
- **Integration.** Backend handoff notes describe API contracts, permissions, and Socket.IO behavior so frontend work can follow real endpoints. The DevOps integration combined the application branches with deployment, migration, monitoring, and recovery configuration.
- **Communication.** The team used Discord to coordinate work and discuss blockers. Meetings were arranged when an important decision or integration issue needed a group discussion.

## Technical Stack

### Infrastructure and DevOps

| Technology | Why DevUP uses it |
|---|---|
| Node.js 22, Docker and Compose | The Node.js images build and run the application. Compose defines service dependencies so the API starts after the database and migrations are ready. |
| Nginx | Serves the built frontend, terminates HTTPS, and routes REST and Socket.IO requests through one browser origin. |
| Prometheus 3.16.0, Node Exporter 1.12.1 and cAdvisor 0.60.6 | Prometheus collects host and container metrics and evaluates alert rules. |
| Grafana 12.4.14 and Gatus | Grafana provides an authenticated dashboard over Prometheus metrics. Gatus runs endpoint checks and serves a separate status page. |
| MySQL backup container | Runs scheduled dumps. The file-copy hook also saves uploaded files so they can be restored with database records. |

### Application and data

| Layer | Technology and purpose |
|---|---|
| Frontend | React 19.0.0 and TypeScript 5.7.3 provide reusable, typed UI components. Vite 6.4.3 builds the single-page application. |
| Workspace tools | dnd-kit 6.3.1 handles board drag and drop. Tiptap 3.35.0 powers note editing. Lucide provides consistent icons across the shared design system. |
| API | NestJS 11.2.5 uses domain modules, controllers, services, guards and DTO validation. Swagger 11.4.7 generates API documentation. The backend lockfile resolves TypeScript 5.9.3. |
| Data | MySQL 8.4 provides transactions and relational constraints. TypeORM 1.1.1 maps entities and runs versioned migrations, and mysql2 3.24.4 provides the driver. |
| Real time | Socket.IO 4.8.4 provides live chat delivery, room-based broadcasts and reconnect support. |
| External services | GitHub OAuth and the GitHub REST API provide repository access. Resend’s HTTP API delivers account codes. |

### Testing and verification

- The backend uses Jest 30.5.2 for unit tests and Supertest 7.2.2 for HTTP end-to-end tests. Run `npm ci` in `apps/backend`, then `npm test` or `npm run test:e2e`. Use a dedicated test environment for integration work.
- The frontend uses TypeScript checks, Playwright 1.65.1 and axe-core’s Playwright integration. Run `npm ci` in `apps/frontend`, then `npm run check` and `npm run build`. The browser accessibility checks are available through `npm run verify:a11y` after installing the Playwright browsers.
- Docker Compose can validate its configuration with `config --quiet` before starting services.

### Design principles and security practices

- **Modular backend.** NestJS controllers define API endpoints, services handle business rules, and TypeORM repositories and transactions handle persistence. Schema changes use explicit migrations.
- **Account security.** Argon2 hashes passwords. JWT guards protect authenticated operations, and token-version checks support revocation. Email-based two-factor authentication uses a separate code challenge during login when enabled.
- **Workspace authorization.** The backend checks ownership or membership as required by the operation. It validates API inputs and scopes file access to the workspace.
- **GitHub credentials.** The OAuth flow uses PKCE and state validation. The backend encrypts repository access tokens before storing them and uses HTTPS for outbound GitHub requests.
- **Operational boundaries.** Nginx is the only service with published host ports, all on loopback. MySQL and the API communicate over Docker networks. Provider credentials and database secrets are configured outside Git.

## Architecture

The browser talks to Nginx over HTTPS. Nginx serves the React build and forwards REST requests and Socket.IO traffic to the same NestJS application. MySQL stores relational application data, while the backend writes uploaded files to filesystem storage. Docker mounts that storage as the persistent `backend_storage` volume.

**Application traffic**

```mermaid
flowchart LR
    Browser -->|HTTPS| Nginx
    Nginx --> UI["React app"]
    Nginx -->|REST and Socket.IO| API["NestJS"]
    API --> DB[("MySQL 8.4")]
    API --> Files[("Uploaded files")]
    API --> GitHub["GitHub OAuth and REST API"]
    API --> Resend["Resend email API"]
    Migrate["Migration job"] --> DB
```

**Monitoring and recovery**

```mermaid
flowchart LR
    Exporters["Node Exporter and cAdvisor"] --> Prometheus
    Grafana -->|Queries| Prometheus
    Nginx --> Grafana
    Nginx --> Gatus
    Gatus -.->|Checks| Services["Application and infrastructure"]
    Backup["Backup worker"] -->|Dumps| DB[("MySQL")]
    Backup -->|Copies| Files[("Uploaded files")]
    Backup -->|Writes| Snapshots[("Local snapshots")]
```

## Project Structure

```text
.
├── apps/
│   ├── backend/
│   │   ├── src/
│   │   │   ├── database/         # Data source and TypeORM migrations
│   │   │   ├── modules/          # API domains, entities, services and gateways
│   │   │   ├── app.module.ts
│   │   │   └── main.ts
│   │   ├── test/                # HTTP end-to-end configuration and tests
│   │   └── package.json
│   └── frontend/
│       ├── src/
│       │   ├── features/        # Landing, account and workspace screens
│       │   └── shared/          # UI components, styles and localization
│       ├── scripts/             # Browser and source checks
│       └── package.json
├── docs/
│   ├── architecture/
│   ├── backend-audit/
│   └── development/
├── devops/                     # Deployment and operations
│   ├── .env.example
│   ├── docker-compose.yml
│   ├── Makefile
│   ├── docker/                 # Application container builds
│   ├── nginx/                  # HTTPS reverse proxy
│   ├── monitoring/             # Dashboard, metrics, alerts and status checks
│   ├── scripts/                # TLS setup and backup file copy
│   └── docs/                   # Deployment and recovery runbooks
├── Makefile
├── devup_diagram.svg           # Schema diagram shipped with this README
└── README.md
```

## Database Schema

DevUP uses MySQL. TypeORM manages the schema through migrations, and the backend accesses it through repositories and SQL queries.

![DevUP Database Schema](./devup_diagram.svg)

[Open the full-size diagram](./devup_diagram.svg) to read the fields and follow relationships.

### Tables

DevUP actively uses **25 database tables**.

#### Users and authentication

| Table | Purpose | Key fields |
|---|---|---|
| `users` | Stores user accounts, profiles, and account security settings. | `id`, `username`, `email`, `password_hash`, `status`, `token_version`, `is_two_factor_enabled` |

Usernames and email addresses are unique.

#### Workspaces and memberships

| Table | Purpose | Key fields |
|---|---|---|
| `workspaces` | Stores workspaces and identifies their owners. | `id`, `owner_id`, `name`, `reporting_time_zone`, `archived_at` |
| `workspace_memberships` | Tracks who belongs to each workspace and stores member preferences. | `id`, `workspace_id`, `user_id`, `joined_at`, `chat_read_at`, `backlog_views` |
| `workspace_invitations` | Tracks invitations and their responses. | `id`, `workspace_id`, `invited_by_id`, `invited_user_id`, `invited_email`, `status`, `expires_at` |
| `workspace_kanban_settings` | Stores board columns and the active work-in-progress limit. | `id`, `workspace_id`, `active_wip_limit`, `board_columns` |

Each user can have one membership per workspace. Each workspace can have one row of Kanban settings.

#### Projects and milestones

| Table | Purpose | Key fields |
|---|---|---|
| `workspace_projects` | Stores projects within a workspace. | `id`, `workspace_id`, `owner_membership_id`, `name`, `status`, `target_date` |
| `project_milestones` | Stores milestones for a project. | `id`, `project_id`, `name`, `target_date` |
| `project_task_links` | Links a task to a project and, optionally, a milestone. | `task_id`, `project_id`, `milestone_id` |

The project owner points to a workspace membership. The primary key on `project_task_links.task_id` allows at most one project link per task.

#### Tasks and assignments

| Table | Purpose | Key fields |
|---|---|---|
| `tasks` | Stores work items, board placement, and deadlines. | `id`, `workspace_id`, `creator_id`, `task_number`, `title`, `status`, `priority`, `board_column_id`, `due_date` |
| `task_assignments` | Stores the current assignee of a task. | `id`, `task_id`, `user_id`, `assigned_by_id`, `assigned_at` |
| `task_dependencies` | Records which tasks depend on other tasks. | `id`, `task_id`, `depends_on_task_id` |
| `task_comments` | Stores comments on tasks. | `id`, `task_id`, `author_id`, `content`, `created_at` |
| `task_status_history` | Records status changes used by task reports. | `id`, `task_id`, `from_status`, `to_status`, `changed_by_id`, `changed_at` |
| `task_watchers` | Tracks users who watch a task for updates. | `task_id`, `user_id` |

The readable `task_number` is a unique, auto-incrementing `INT UNSIGNED`. An assignment has a unique `task_id`, so a task can have at most one assignee. The dependency pair `(task_id, depends_on_task_id)` is unique.

#### GitHub integration

| Table | Purpose | Key fields |
|---|---|---|
| `repositories` | Stores workspace repository connections, encrypted GitHub credentials, and sync state. | `id`, `workspace_id`, `github_repository_id`, `full_name`, `default_branch`, `encrypted_oauth_token`, `last_synced_at`, `disconnected_at` |
| `repository_commits` | Stores synchronized commits for commit history and statistics. | `id`, `repository_id`, `sha`, `message`, `committed_at`, `github_url` |

A GitHub repository ID is unique within a workspace. The pair `(repository_id, sha)` prevents duplicate commits for the same connection.

#### Chat, direct messages, and friendships

| Table | Purpose | Key fields |
|---|---|---|
| `chat_messages` | Stores messages sent in a workspace. | `id`, `workspace_id`, `sender_id`, `content`, `reply_to_id`, `created_at` |
| `direct_conversations` | Stores two-user conversations and each participant’s read position. | `id`, `user_a_id`, `user_b_id`, `user_a_last_read_at`, `user_b_last_read_at` |
| `direct_messages` | Stores messages sent in a direct conversation. | `id`, `conversation_id`, `sender_id`, `content`, `reply_to_id`, `created_at` |
| `friendships` | Stores friend requests and the relationship status between two users. | `id`, `user_a_id`, `user_b_id`, `requested_by_id`, `status` |

Both `direct_conversations` and `friendships` enforce uniqueness on `(user_a_id, user_b_id)`. Message replies use `reply_to_id`, which the application validates.

#### Notifications and activities

| Table | Purpose | Key fields |
|---|---|---|
| `notifications` | Stores user notifications and their read state. | `id`, `user_id`, `workspace_id`, `type`, `message`, `payload`, `read_at` |
| `notification_preferences` | Stores the notification categories a user has turned off. | `user_id`, `category` |
| `activities` | Records events for the workspace activity feed. | `id`, `workspace_id`, `actor_user_id`, `action_type`, `resource_type`, `resource_id`, `metadata`, `created_at` |

A notification stays unread while `read_at` is `NULL`.

#### Files and notes

| Table | Purpose | Key fields |
|---|---|---|
| `workspace_files` | Stores metadata and storage keys for uploaded files. | `id`, `workspace_id`, `uploader_id`, `task_id`, `display_name`, `storage_key`, `size_bytes` |
| `notes` | Stores workspace notes and their pin state. | `id`, `workspace_id`, `creator_id`, `title`, `content`, `pinned_at` |

File storage keys are unique. A file can optionally reference a task.

### Identifiers, Timestamps, and Types

- **Identifiers and keys.** DevUP stores UUIDs as `CHAR(36)`. A primary key identifies a row, and a foreign key links it to another table. Most tables use `id` as the primary key. `project_task_links` uses `task_id`.
- **Composite primary keys.** `task_watchers` uses `(task_id, user_id)`, and `notification_preferences` uses `(user_id, category)`.
- **Timestamps and soft deletion.** Creation and update timestamps use `DATETIME(6)` where present. Soft-deleted records, such as tasks and notes, keep their row and set `deleted_at`. Normal reads filter out those rows.
- **Nullable fields.** `NULL` represents an optional value or a state that has yet to occur. Examples include a project link’s `milestone_id` and a notification’s `read_at`.
- **Enums and JSON.** MySQL `ENUM` limits fields such as task status and priority to defined values. `JSON` stores structured values such as board columns, saved backlog views, notification payloads, and activity metadata.
- **Delete rules.** `CASCADE` removes dependent rows, such as commits when their repository row is deleted. `RESTRICT` blocks deletion while a reference exists, such as a user who still owns a workspace. `SET NULL` keeps the dependent row and clears its optional link, such as a deleted milestone’s ID on a project task link.

## Features List

| Feature | Description | Contributors |
|---|---|---|
| Accounts and onboarding | Register, sign in and out, verify email, change or recover passwords, edit profiles, and set an avatar. | anguenda, khhihi, mbenjbar, ntahadou |
| Two-factor authentication | Enable, confirm, resend and disable email-code two-factor authentication and use it at sign-in. | khhihi, anguenda, ntahadou |
| Workspaces and team management | Create, update, archive, unarchive, and delete workspaces. Invite users, manage membership, and transfer ownership. | anguenda, ntahadou |
| Backlog and Kanban | Create and assign tasks, edit board columns, move cards, set deadlines and save backlog views. | khhihi, mbenjbar, anguenda, ntahadou |
| Dependencies, blockers and comments | Link dependent tasks, mark blockers, leave comments and record task status changes. | khhihi, mbenjbar, ntahadou |
| Projects and milestones | Group tasks into projects, define milestones and view progress. | ntahadou, anguenda |
| Workspace chat and direct messages | Exchange live messages, load history, reply to messages and track unread state. | anguenda, khhihi, mbenjbar, ntahadou |
| Friendships | Search for users, send and handle friend requests, and list or remove friends. | khhihi, ntahadou |
| Files | Upload, preview supported formats, download, filter and delete workspace files. | anguenda, khhihi, mbenjbar, ntahadou |
| Notes | Create, edit, pin and delete workspace notes with a rich-text editor. | khhihi, ntahadou |
| Notifications and activity | Review the notification inbox, workspace timeline and owner audit events. Manage preferences and watch tasks. | anguenda, khhihi, ntahadou |
| GitHub repository integration | Connect and disconnect a public repository, browse branches and contributors, sync commits, and review the seven-day commit chart. | anguenda, ntahadou |
| Workspace analytics | Review workload, completed work, cumulative flow and time in task stages using task history. | ntahadou |
| Shared UI and localization | Use a reusable component system, change theme and switch among English, French and Spanish. | ntahadou |
| Monitoring and recovery | View the status page and metrics dashboard and recover database and uploaded-file backups through the deployment stack. | elkharti |

## Modules

### Summary

The proposal follows Chapter IV of the ft_transcendence subject. A Major is worth 2 points and a Minor is worth 1 point.

| Module | Type | Points | Implementation | Contributors |
|---|---|---:|---|---|
| IV.1 Frontend and backend frameworks | Major | 2 | React UI and NestJS API. | ntahadou, anguenda |
| IV.1 Real-time features | Major | 2 | Authenticated Socket.IO rooms, live delivery and history recovery. | anguenda, khhihi, mbenjbar, ntahadou |
| IV.1 User interaction | Major | 2 | Direct messages, profiles and a friends list with request and removal flows. | anguenda, khhihi, mbenjbar, ntahadou |
| IV.1 ORM | Minor | 1 | TypeORM entities, repositories, transactions and migrations. | anguenda, khhihi, mbenjbar |
| IV.1 Custom design system | Minor | 1 | Shared tokens, icons, typography and more than ten reusable controls. | ntahadou |
| IV.1 Advanced search | Minor | 1 | The Files view combines text search, type and uploader filters, sorting and pagination. | ntahadou, mbenjbar |
| IV.2 Multiple languages | Minor | 1 | English, French and Spanish UI dictionaries and a language switcher. | ntahadou |
| IV.3 Organization system | Major | 2 | Workspace lifecycle, invitations, member removal and workspace-scoped operations. | anguenda, ntahadou |
| IV.3 Two-factor authentication | Minor | 1 | Optional email-code enrollment and sign-in challenges with resend and disable flows. | khhihi, anguenda, ntahadou |
| IV.7 Monitoring with Prometheus and Grafana | Major | 2 | Exporters, custom dashboard, alert rules and authenticated Grafana. | elkharti |
| IV.7 Health, status, backups and recovery | Minor | 1 | Health checks, Gatus, scheduled MySQL and file backups, and recovery runbooks. | elkharti |
| IV.10 GitHub repository integration | Major | 2 | Secure repository connection, commit synchronization and local statistics. | anguenda, ntahadou |

**Proposed total** is 6 Majors × 2 + 6 Minors × 1 = **18 points**, including the GitHub custom Major proposed for evaluation under IV.10.

### Justification and implementation

**Application foundation.** React provides reusable views and NestJS organizes backend domains and validation. The framework Major covers both layers. TypeORM is the separate persistence module, with repositories, transactions and explicit MySQL migrations.

**Real-time delivery and user interaction.** The real-time module covers authenticated gateway connections, targeted room broadcasts, disconnect handling and history retrieval after reconnect. The user-interaction module covers participant-facing workflows: profiles, friend requests, a friends list, removal and direct conversations.

**Design, search and language.** The design system includes reusable buttons, icon buttons, inputs, text areas, checkboxes, switches, badges, avatars, dialogs, cards, tabs and menus, with shared colors and typography. Files combines text search with file-type and uploader filters, sorting and pagination. Notes also supports search, sorting and pagination. Both views operate on data loaded into the browser. English, French and Spanish use a shared dictionary and switcher with localized dates, numbers, and common validation messages.

**Organization and account security.** A workspace is the organization boundary. Owners can manage the workspace and membership, while members can work with the tasks, documents and collaboration features they can access. Users can opt into a verified-email code challenge for sign-in, with enrollment, challenge confirmation, resend and disable flows.

**DevOps.** Prometheus scrapes Node Exporter and cAdvisor and evaluates alert rules. Grafana exposes a provisioned dashboard behind authentication. Gatus and the scheduled MySQL and file snapshots form a separate health and recovery module.

The file workflow supports uploads, previews and deletion. Its server-side checks cover upload size and workspace access. Format validation is the remaining file-module criterion. The advanced analytics module requires export, and the accessibility module requires full WCAG 2.1 AA conformance. The current analytics and accessibility work appears in the feature and testing documentation. GitHub OAuth grants repository access for an existing DevUP account.

#### GitHub Custom Major Module

##### Why We Chose This Module

DevUP is a project management platform designed for software development teams. Since developers use GitHub to manage their source code, we decided to integrate GitHub directly into our workspaces.

Our goal is to bring project management and development activity together in one platform. The workspace owner connects a public GitHub repository, and workspace members can access its information without connecting their individual GitHub accounts.

##### What Technical Challenges It Addresses

The GitHub integration addresses several technical challenges:

- **Secure authorization:** We implemented OAuth 2.0 with PKCE, state validation, and temporary sessions to protect the authorization process.
- **Token encryption:** We use AES-256-GCM to encrypt GitHub access tokens before storing them in MySQL. We use an authentication tag to detect modifications and AAD to bind each encrypted token to its repository.
- **Access control:** We verify workspace membership, ownership, and GitHub repository permissions to prevent unauthorized operations.
- **API pagination:** We retrieve data across multiple GitHub API pages while controlling the number of requests.
- **Error handling:** We handle rate limits, network failures, request timeouts, invalid responses, and permission errors.
- **Concurrency management:** When multiple users request synchronization at the same time, we reuse the same ongoing operation within the backend instance instead of sending duplicate requests to GitHub.
- **Database consistency:** We use TypeORM transactions to store commits and update repository information consistently.
- **Duplicate prevention:** We use commit SHAs and database unique constraints to prevent storing the same commit multiple times.
- **Data processing:** We validate and transform GitHub responses, group stored commits by date, and calculate daily commit statistics.

##### How It Adds Value to Our Project

The integration allows workspace members to:

- Access repository information directly from DevUP.
- View branches, commits, and contributors.
- Monitor development activity through a seven-day commit chart.
- Browse previously synchronized commits without making additional GitHub API requests.
- Open repository resources directly on GitHub.
- Track successful and failed synchronizations through the workspace activity feed.

This improves collaboration and gives team members better visibility into development activity without constantly switching between platforms.

##### Why It Deserves Major Module Status (2 Points)

We built a complete system that manages repository connections, protects sensitive credentials, controls user permissions, synchronizes external data, prevents duplicate operations, and stores and processes information in our database.

The complexity comes from making all these mechanisms work together securely and reliably across the backend, frontend, and database.

Even independently of OAuth, the synchronization system, database management, concurrency control, and commit analytics represent substantial technical work.

Because of its technical complexity, practical value, and direct relevance to DevUP, we believe this integration deserves Major module status worth 2 points under section IV.10 of the ft_transcendence subject.

## Individual Contributions

### anguenda — Tech Lead / Backend

- Established the local MySQL and backend foundation and organized NestJS code by domain (`93647cf`, `317f22c`).
- Built workspace access and invitation workflows, workspace chat, files, activity history and notifications (`ad40fd9`, `d6a8b27`, `a35572b`, `1aa241a`, `1d1e7d2`, `3aabca2`).
- Implemented GitHub repository authorization, manual synchronization and GitHub dashboard improvements (`966cc97`, `1451898`). The sync needed to handle concurrent requests and keep stored commits and sync metadata consistent.

### khhihi — Product Owner / Backend

- Implemented task workflows, dependency and blocker logic, and workspace notes (`4a77700`, `33dfa64`, `79f1d01`, `cd8ee42`).
- Built direct conversations and live messaging, friendship management, and account recovery and verification flows (`f102634`, `797ee3f`, `6a877a7`, `8cdfa2b`). Added two-factor flows and logout revocation with chat disconnection (`0b47157`).
- Updated backend specifications and lint checks as these workflows changed (`49b6504`, `7a6b539`).

### mbenjbar — Developer / Backend

- Extended task creation, assignment and board updates, including task numbers and date handling (`210ba80`, `88996d3`).
- Simplified Kanban transitions and calendar behavior, and updated task service tests (`88996d3`, `8bd9428`).
- Implemented direct-message replies and unread counts, and refined gateway behavior (`184afe3`, `cb3be33`). Also contributed file filters and an avatar upload fix (`d401454`, `539a0e0`).

### elkharti — Project Manager / DevOps

- Built and organized the deployment stack, including container builds, migrations, TLS and the Nginx proxy (`40e5232`, `df0ae7f`).
- Set up the Grafana dashboard, Prometheus metrics and alerts, and the Gatus health page. The final status page runs on its own HTTPS port (`e0213f2`).
- Added scheduled MySQL snapshots and uploaded-file backups with restore procedures (`1323a6a`, `bfb8e03`). The recovery workflow had to preserve both file records and their stored contents.

### ntahadou — Developer / Frontend

- Built the DevUP landing and workspace UI and integrated it with backend APIs. Refined the landing page and workspace preview in the current deployment (`fa48cde`, `a909887`, `512225d`, `899a281`).
- Delivered board placement, saved backlog views, onboarding, projects and milestones, charts, notification UI, and chat improvements. Some workflows required matching contract changes in the backend (`ba129ab`, `f00f537`, `9305e9d`, `26018bf`, `0cdf054`, `a8759d5`, `9a1165f`).
- Consolidated reusable controls, completed the three-language UI, and added repeatable accessibility checks (`a6a5523`, `d9937c8`, `2141c0a`).

## Resources

### Documentation

- [React](https://react.dev/learn), [TypeScript](https://www.typescriptlang.org/docs/), [Vite](https://vite.dev/guide/), [dnd-kit](https://docs.dndkit.com/) and [Tiptap](https://tiptap.dev/docs).
- [NestJS](https://docs.nestjs.com/), [NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction), [TypeORM](https://typeorm.io/) and [MySQL 8.4](https://dev.mysql.com/doc/refman/8.4/en/).
- [Socket.IO](https://socket.io/docs/v4/), [GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps), [GitHub REST API](https://docs.github.com/en/rest) and [Resend Email API](https://resend.com/docs/api-reference/emails/send-email).
- [Docker Compose](https://docs.docker.com/compose/), [Nginx HTTPS](https://nginx.org/en/docs/http/configuring_https_servers.html), [Prometheus](https://prometheus.io/docs/), [Grafana](https://grafana.com/docs/grafana/latest/) and [Gatus](https://github.com/TwiN/gatus).
- [Jest](https://jestjs.io/docs/getting-started), [Playwright](https://playwright.dev/docs/intro) and [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing).
- DevUP’s [local deployment guide](devops/docs/LOCAL.md), [backup guide](devops/docs/BACKUP_AND_RESTORE.md), [development workflow](docs/development/DEVELOPMENT_WORKFLOW.md), and [frontend accessibility report](apps/frontend/docs/ACCESSIBILITY_REPORT.md).

### How AI was used

AI assistance helped draft the workspace backlog and project documentation, develop and review frontend workflows, and implement and test backend changes for notifications and chat. It also helped research technical options, diagnose browser console issues, and work through Docker Compose and HTTPS configuration. The repository draft and Git history record the affected work. AI also assisted with consolidating this README and checking it against the implementation.
