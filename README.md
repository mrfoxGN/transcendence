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
  - [Recovery procedure](#recovery-procedure)
- [Team Information](#team-information)
- [Project Management](#project-management)
- [Technical Stack](#technical-stack)
  - [Infrastructure and DevOps](#infrastructure-and-devops)
  - [Containers](#containers)
  - [Networking and HTTPS](#networking-and-https)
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

2. Set `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `JWT_SECRET`, `GRAFANA_ADMIN_PASSWORD`, and `GRAFANA_SECRET_KEY` in `.env`. Keep the file private and ignored by Git. The integration settings below explain the optional email and GitHub configuration. Node.js 22 is supplied by the application build images.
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

Restore operates in place. Make stops the backend and scheduled backup worker, imports the database archive, copies the uploaded files, and restarts both services after success. Restoring replaces the database contents; the file-copy step merges the saved files into existing upload storage rather than deleting additional files.

### Recovery procedure

1. Keep a completed backup folder containing both `mysql.tgz` and `files/`. Preserve the instance configuration in `.env`, especially the GitHub token encryption key needed to read previously stored repository credentials.
2. On a replacement machine, obtain the repository, restore its `.env` privately, and copy the selected backup folder into `backups/` at the repository root.
3. Run `make up` to build and start the services, including MySQL and migrations.
4. Run `make restore BACKUP=<timestamp>` using the name of the completed backup folder.
5. Reload Nginx after the backend restarts so that it resolves the current backend container address:

   ```sh
   docker compose --env-file .env -f devops/docker-compose.yml exec -T nginx nginx -s reload
   ```

6. Check `https://localhost/health`, sign in with an account that existed in the snapshot, inspect a known application record, and download a known uploaded file. Check the Gatus page and use `make logs` if a service is unavailable.

Recovery was tested in an isolated deployment by deleting its database contents and uploaded files, restoring a snapshot, and verifying recovered records and exact file contents. Local backups do not protect against loss of the host disk; copy completed backup folders to separate storage when that protection is needed. Such an external copy is not automated by this deployment.

## Team Information

| 42 Login | Assigned Role | Technical Responsibility |
|---|---|---|
| khhihi | Product Owner | Backend development |
| elkharti | Project Manager | DevOps |
| anguenda | Tech Lead | Backend development |
| mbenjbar | Developer | Backend development |
| ntahadou | Developer | Frontend development |

## Project Management

- **Work organization:** the work was split into three areas: frontend, backend, and DevOps. Each team member had clear responsibilities, and features requiring frontend and backend integration were developed collaboratively.
- **Meetings:** team meetings were organized whenever important decisions, technical discussions, or blockers required coordination.
- **Task tracking:** numbered feature tasks and a project improvement backlog were used during development. Git branches and commits record the integrated changes; the historical backlog is not included in this submission.
- **Communication:** Discord.
- **Version control:** each developer worked on separate Git branches. Completed features were reviewed and integrated into `main` using GitHub.

## Technical Stack

| Layer | Technology | Purpose and rationale |
|---|---|---|
| Frontend | **React, TypeScript, Vite** | Builds a responsive, component-based interface with type safety and fast development. |
| Backend API | **NestJS** | Provides a modular architecture with dependency injection, request validation, authentication, and authorization. |
| Database | **MySQL** | Provides relational data storage, foreign-key constraints, and transactions for users, workspaces, tasks, and repository data. |
| ORM | **TypeORM** | Maps TypeScript entities to database tables, simplifies database queries, and manages schema changes through migrations. |
| Real-time communication | **Socket.IO** | Enables real-time workspace chat, direct messaging, and event delivery. |
| Authentication | **JWT, Argon2** | Secures user sessions and protects passwords through hashing. |
| External integration | **GitHub API, OAuth 2.0** | Connects GitHub repositories to workspaces and retrieves development activity securely. |
| Email service | **Resend** | Handles email verification, password recovery, and two-factor authentication. |
| Reverse proxy | **Nginx** | Serves the frontend, manages HTTPS, and routes requests to the backend. |
| Containers | **Docker, Docker Compose** | Packages application services into containers and manages their dependencies. |

### Infrastructure and DevOps

- **Docker and Docker Compose:** services run in containers, and `make up` builds and starts the deployment.
- **Nginx and HTTPS:** Nginx serves the frontend, forwards API and Socket.IO requests to the backend, and provides HTTPS using a self-signed localhost certificate.
- **Prometheus and Grafana:** Prometheus collects host and container metrics through Node Exporter and cAdvisor. Grafana provides an authenticated custom dashboard. Alerting rules monitor CPU, memory, and disk usage.
- **Gatus:** provides a status page and checks application and infrastructure service availability through internal Docker networks.
- **Persistent storage:** Docker volumes preserve MySQL data and uploaded files when containers are recreated.
- **Automated backups and recovery:** a dedicated container backs up MySQL and uploaded files at startup and every 24 hours, with seven-day local retention. Manual backup and restore commands are available through Make and were tested in an isolated deployment.
- **Container logs:** backend, Nginx, and MySQL logs use rotation limits to control disk usage.

### Containers

- **Multi-stage Dockerfiles.** The backend and frontend Dockerfiles use separate build and runtime stages. The backend runtime contains compiled JavaScript and production dependencies. The Nginx image contains the built frontend assets.
- **Backend non-root user.** The backend runs as the `node` user, with write permissions for the upload directory. User privileges vary across containers.
- **Certificate generation.** During `make up`, Compose starts a dedicated initialization container that generates the self-signed localhost certificate. Nginx waits for that container to finish.

### Networking and HTTPS

- **HTTP redirection.** Nginx redirects HTTP on port 80 to HTTPS on port 443.
- **Status page.** Nginx serves the Gatus status page over HTTPS on port 8443.
- **Published ports.** Nginx is the only service that publishes host ports, all bound to `127.0.0.1`. Other services communicate through Docker networks.
- **Network isolation.** The database and monitoring networks are configured as internal Docker networks.
- **Caching.** The current deployment runs without Redis.

## Architecture

The browser talks to Nginx over HTTPS. Nginx serves the React build and forwards REST requests and Socket.IO traffic to the same NestJS application. MySQL stores relational application data, while the backend writes uploaded files to filesystem storage. Docker mounts that storage as the persistent `backend_storage` volume.

**Application traffic**

```mermaid
flowchart LR
    Browser["Browser: React executes here"]

    subgraph Web["nginx container"]
        Nginx["Nginx: TLS termination and reverse proxy"]
        Frontend["Built HTML, CSS and JavaScript<br/>/usr/share/nginx/html"]
        Frontend -->|Serve static files| Nginx
    end

    API["backend container<br/>NestJS on port 3000"]
    DB[("MySQL 8.4 on port 3306<br/>mysql_data volume")]
    Files[("backend_storage volume<br/>Mounted at /app/storage")]
    GitHub["GitHub OAuth and REST API"]
    Resend["Resend email API"]
    Migrate["migrate: one-shot job<br/>Same image as backend"]

    Browser <-->|HTTPS on localhost:443| Nginx
    Nginx <-->|Internal HTTP: API and Socket.IO| API
    API <-->|SQL reads and writes| DB
    API <-->|Read and write uploaded files| Files
    API <-->|HTTPS: token exchange and API requests| GitHub
    Browser -.->|HTTPS: GitHub authorization page| GitHub
    API -->|HTTPS: send account emails| Resend
    Migrate -->|Apply TypeORM pending migrations| DB
```

The frontend files are built into the Nginx image; there is no separate frontend runtime container. React executes in the browser after those files are downloaded. Nginx removes the `/api/` prefix before forwarding requests to `backend:3000`, and proxies `/socket.io/` to the same backend. During GitHub authorization, the browser also visits GitHub directly; GitHub redirects it back to the configured callback through Nginx. Compose starts the backend only after MySQL is healthy and migrations have completed successfully.

**Monitoring and recovery**

```mermaid
flowchart TB
    subgraph Monitoring["Monitoring: requests and data flow"]
        Browser["Browser"]
        Nginx["Nginx HTTPS proxy"]
        Grafana["Grafana: authenticated dashboard<br/>Internal port 3000"]
        Gatus["Gatus: status page<br/>Internal port 8080"]
        Prometheus["Prometheus: metrics and alert rules<br/>Internal port 9090"]
        Node["Node Exporter: host metrics<br/>Internal port 9100"]
        Cadvisor["cAdvisor: container metrics<br/>Internal port 8080"]
        Services["Configured service endpoints"]

        Browser <-->|HTTPS: 443 for Grafana, 8443 for Gatus| Nginx
        Nginx <-->|HTTP: /grafana/| Grafana
        Nginx <-->|HTTP: status page| Gatus
        Grafana -->|HTTP queries to Prometheus| Prometheus
        Node -->|Metrics pulled by Prometheus every 15 seconds| Prometheus
        Cadvisor -->|Metrics pulled by Prometheus every 15 seconds| Prometheus
        Gatus -.->|HTTP, HTTPS and TCP checks every 30 seconds| Services
    end

    subgraph Recovery["Backup and recovery: data flow"]
        DB[("MySQL database")]
        Files[("backend_storage volume<br/>Mounted at /uploads in backup containers")]
        Backup["backup worker<br/>Startup, every 24 hours, or make backup"]
        Snapshots[("Host: backups/timestamp/<br/>mysql.tgz and files/")]
        Restore["make restore BACKUP=timestamp<br/>One-off backup containers"]

        DB -->|Database dump| Backup
        Files -->|Post-backup file copy| Backup
        Backup -->|Write database archive and files| Snapshots
        Snapshots -->|Read selected backup folder| Restore
        Restore -->|Import database archive| DB
        Restore -->|Copy files into upload storage| Files
    end
```

Prometheus initiates the metric requests shown above and also scrapes its own metrics. Grafana queries Prometheus through its server-side data source. Gatus checks eight endpoints: Backend, Frontend through Nginx, MySQL, Prometheus, Grafana, Node Exporter, cAdvisor, and itself. These checks originate inside Docker networks. The browser accesses Grafana at `https://localhost/grafana/` and Gatus at `https://localhost:8443/`; `/status` and `/status/` redirect to the Gatus address. Alert rules are evaluated by Prometheus; no Alertmanager or external notification receiver is configured.

The backup container reads MySQL over the `database` network and accesses uploaded files through the shared storage volume. Its `/backups` directory is a bind mount of the host's `backups/` directory. The database dump and the uploaded-file copy are sequential operations, not an atomic snapshot across both stores. During restore, Make stops the backend and scheduled backup worker, runs a database restore and a file copy in temporary containers, and starts the backend and worker again.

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
├── devops/                     # Deployment and operations
│   ├── .env.example
│   ├── docker-compose.yml
│   ├── Makefile
│   ├── docker/                 # Application container builds
│   ├── nginx/                  # HTTPS reverse proxy
│   ├── monitoring/             # Dashboard, metrics, alerts and status checks
│   └── scripts/                # TLS setup, backup file copy and API smoke checks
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
| `tasks` | Stores work items, board placement, and deadlines. | `id`, `workspace_id`, `creator_id`, `task_number`, `title`, `status`, `priority`, `position`, `due_at` |
| `task_assignments` | Stores the current assignee of a task. | `id`, `task_id`, `user_id`, `assigned_by_id`, `assigned_at` |
| `task_dependencies` | Records which tasks depend on other tasks. | `id`, `task_id`, `depends_on_task_id` |
| `task_comments` | Stores comments on tasks. | `id`, `task_id`, `author_id`, `content`, `created_at` |
| `task_status_history` | Records status changes used by task reports. | `id`, `task_id`, `from_status`, `to_status`, `changed_by_id`, `changed_at` |
| `task_watchers` | Tracks users who watch a task for updates. | `task_id`, `user_id` |

The backend assigns `task_number` as an `INT UNSIGNED` and displays it as `TASK-1`, `TASK-2`, and so on. MySQL enforces uniqueness on `(workspace_id, task_number)`, so different workspaces can each have a `TASK-1`. An assignment has a unique `task_id`, so a task can have at most one assignee. The dependency pair `(task_id, depends_on_task_id)` is unique.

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

| # | Module | Type | Points | Justification | Implementation | Contributors |
|---:|---|---|---:|---|---|---|
| 1 | Frontend framework — React | Minor | 1 | Build reusable screens for workspace workflows. | React components and shared controls render the landing page and workspace UI. | ntahadou |
| 2 | Backend framework — NestJS | Minor | 1 | Organize the API by domain and centralize validation. | NestJS domain modules use controllers, services, guards, and validated DTOs. | anguenda, khhihi, mbenjbar |
| 3 | Real-time features — WebSockets | Major | 2 | Deliver messages and events as they happen. | Authenticated Socket.IO gateways broadcast to scoped rooms. Clients recover message history after reconnecting. | khhihi, mbenjbar, ntahadou |
| 4 | User interaction — Chat, profiles, friends | Major | 2 | Let users find teammates and communicate directly. | Profiles and friendship flows support requests and removal. Direct conversations support messages, replies, and unread counts. |  khhihi, mbenjbar, ntahadou |
| 5 | ORM — TypeORM | Minor | 1 | Keep relational updates consistent and evolve the schema safely. | TypeORM maps entities to MySQL and provides repositories, transactions, and versioned migrations. | anguenda, khhihi, mbenjbar |
| 6 | Complete notification system | Minor | 1 | Help users keep up with relevant workspace changes. | The notification inbox stores read state and supports category preferences and task watching. |  khhihi, ntahadou |
| 7 | Real-time collaborative features | Minor | 1 | Let teammates coordinate while working in the same workspace. | Workspace chat delivers messages live to members through authenticated workspace rooms. | anguenda, ntahadou |
| 8 | Custom-made design system | Minor | 1 | Keep controls and visual styles consistent across screens. | Shared design tokens, typography, icons, and reusable controls support the workspace UI. | ntahadou |
| 9 | Advanced search functionality | Minor | 1 | Help users find files and notes in busy workspaces. | Files support text search, type and uploader filters, sorting, and pagination. Notes support search, sorting, and pagination. | ntahadou, mbenjbar |
| 10 | File upload and management system | Minor | 1 | Keep project attachments accessible to workspace members. | Workspace-scoped uploads, previews, and deletion use server-side size and access checks. | khhihi |
| 11 | Accessibility compliance — WCAG 2.1 AA | Major | 2 | Make workspace workflows usable with keyboards and assistive technology. | Shared semantics, focus management, reflow, and contrast improvements are covered by repeatable accessibility checks. The team tested DevUP against WCAG 2.1 AA criteria. | ntahadou |
| 12 | Multiple languages | Minor | 1 | Support teams that work in different languages. | A language switcher uses shared English, French, and Spanish dictionaries and localized dates and numbers. | ntahadou |
| 13 | Additional browser support | Minor | 1 | Let teammates use their preferred browsers. | The team tested DevUP in Google Chrome, Firefox, and Brave. | ntahadou |
| 14 | OAuth 2.0 remote authentication | Minor | 1 | Let workspace owners authorize GitHub access securely. | GitHub OAuth uses PKCE and state validation to grant repository access for existing DevUP accounts. | anguenda, ntahadou (GitHub integration) |
| 15 | Advanced permissions system | Major | 2 | Protect workspace resources and management actions. | Workspace owners manage membership, can move or reassign any task, and can delete tasks. Project owners and workspace owners can manage projects and milestones, link or unlink tasks, and delete projects. Task assignees can move and edit their assigned tasks. Workspace membership controls access to files and other workspace resources. | anguenda, mbenjbar |
| 16 | Organization system | Major | 2 | Group teammates and project work under a shared workspace. | Workspaces support creation and management, invitations, and member removal. | anguenda, ntahadou |
| 17 | Two-factor authentication (2FA) | Minor | 1 | Add a second verification step at sign-in. | Optional email-code challenges support enrollment, confirmation, resend, and disabling. | khhihi, ntahadou |
| 18 | User activity analytics | Minor | 1 | Help teams review workload and delivery trends. | Task history powers workload, completed work, cumulative flow, and time-in-stage charts. | ntahadou |
| 19 | Prometheus and Grafana monitoring | Major | 2 | Expose resource usage and detect operational problems. | Prometheus collects Node Exporter and cAdvisor metrics and evaluates resource alert rules. Grafana serves an authenticated custom dashboard. | elkharti |
| 20 | Health checks, backups and disaster recovery | Minor | 1 | Detect service failures and recover workspace data. | Gatus checks services over internal Docker networks. Scheduled MySQL and upload backups can be restored through Make. | elkharti |
| 21 | Custom Major module — GitHub integration | Major | 2 | Show development activity alongside project work. | The workspace owner connects a public repository. The integration encrypts credentials, synchronizes and deduplicates commits, and displays repository activity. | anguenda, ntahadou |

**Proposed total** is 7 Majors × 2 + 14 Minors × 1 = **28 points**, including the GitHub custom Major proposed for evaluation under IV.10.

### Justification and implementation

**Application foundation.** React provides reusable views and NestJS organizes backend domains and validation. Each framework is listed as a separate Minor module. TypeORM is the separate persistence module, with repositories, transactions and explicit MySQL migrations.

**Real-time delivery and user interaction.** The real-time module covers authenticated gateway connections, targeted room broadcasts, disconnect handling and history retrieval after reconnect. The user-interaction module covers participant-facing workflows: profiles, friend requests, a friends list, removal and direct conversations.

**Design, search and language.** The design system includes reusable buttons, icon buttons, inputs, text areas, checkboxes, switches, badges, avatars, dialogs, cards, tabs and menus, with shared colors and typography. Files combines text search with file-type and uploader filters, sorting and pagination. Notes also supports search, sorting and pagination. Both views operate on data loaded into the browser. English, French and Spanish use a shared dictionary and switcher with localized dates, numbers, and common validation messages.

**Organization and account security.** A workspace is the organization boundary. Owners can manage the workspace and membership, while members can work with the tasks, documents and collaboration features they can access. Users can opt into a verified-email code challenge for sign-in, with enrollment, challenge confirmation, resend and disable flows.

**DevOps.** Prometheus scrapes Node Exporter and cAdvisor and evaluates alert rules. Grafana exposes a provisioned dashboard behind authentication. Gatus and the scheduled MySQL and file snapshots form a separate health and recovery module.

The file workflow supports uploads, previews and deletion. Its server-side checks cover upload size and workspace access. Format validation is the remaining file-module criterion. The user activity analytics Minor uses task history to show workload, completed work, cumulative flow, and time spent in each task stage. The accessibility module requires full WCAG 2.1 AA conformance. The accessibility work appears in the feature and testing documentation. GitHub OAuth grants repository access for an existing DevUP account.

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

### khhihi (Product Owner)

- Defined product requirements, priorities, and expected functionality.
- Developed backend features using NestJS and TypeORM.
- Implemented authentication, email verification, password recovery, and two-factor authentication (2FA).
- Contributed to task management, task dependencies, notes, and direct messaging.

**Challenges and how they were solved**

- *Session security.* Ensured that invalidated sessions could no longer access protected endpoints or continue using existing WebSocket connections through token-version verification and session disconnection.

### elkharti (Project Manager)

- Planned and coordinated the team's work and followed development progress.
- Designed the Docker and Docker Compose architecture.
- Configured Nginx as a reverse proxy with HTTPS.
- Implemented the database migration startup process.
- Built the monitoring system using Prometheus, Grafana, Node Exporter, and cAdvisor.
- Configured the Gatus status page.
- Implemented automated database and file backups, restore procedures, and disaster recovery.

**Challenges and how they were solved**

- *Service startup dependencies.* Configured Docker Compose to wait for MySQL to become healthy and migrations to finish successfully before starting the backend.
- *Data persistence.* Used Docker volumes and automated backups to preserve database records and uploaded files.

### anguenda (Tech Lead)

- Designed the database schema, entity relationships, and migrations.
- Implemented workspace management, membership, invitations, and ownership management.
- Built the GitHub integration, including OAuth 2.0, PKCE, access token encryption, repository management, and commit synchronization.
- Coordinated technical decisions and backend integration.

**Challenges and how they were solved**

- *GitHub credential security.* Used AES-256-GCM encryption and bound encrypted access tokens to their repository IDs to prevent unauthorized modifications and credential swapping.
- *Concurrent synchronization.* Implemented a shared Promise mechanism to prevent multiple synchronization requests from executing simultaneously for the same workspace within one backend instance.
- *Database consistency.* Used transactions, pessimistic locking, and unique constraints to prevent conflicting operations and duplicate records.

### mbenjbar (Developer)

- Contributed to the backend architecture using NestJS, TypeORM, and MySQL.
- Developed and integrated chat and social features.
- Contributed to task management, Kanban workflows, and calendar functionality.
- Improved file management, account workflows, and avatar handling.
- Resolved backend and frontend integration issues and contributed to application stability.

**Challenges and how they were solved**

- *Concurrent task numbering.* Allocated readable task numbers inside a transaction while locking the workspace row, and enforced uniqueness on `(workspace_id, task_number)`. This keeps task numbers unique within a workspace when users create tasks concurrently (`27fce89`).

### ntahadou (Developer)

- Built the frontend using React, TypeScript, and Vite.
- Developed the custom design system and reusable UI components.
- Implemented workspace interfaces, task management, Kanban boards, projects, and analytics dashboards.
- Developed the interfaces for authentication, chat, notifications, files, notes, and GitHub integration.
- Implemented responsive layouts, light and dark themes, and multilingual support.
- Integrated backend APIs and real-time communication into the frontend.

**Challenges and how they were solved**

- *Mobile layout overflow.* Constrained the application shell and scrollable content to the available viewport, and added responsive browser checks for workspace pages so wide boards and other content do not expand the entire page (`c75a303`).

## Resources

### Documentation

- [React](https://react.dev/learn), [TypeScript](https://www.typescriptlang.org/docs/), [Vite](https://vite.dev/guide/), [dnd-kit](https://docs.dndkit.com/) and [Tiptap](https://tiptap.dev/docs).
- [NestJS](https://docs.nestjs.com/), [NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction), [TypeORM](https://typeorm.io/) and [MySQL 8.4](https://dev.mysql.com/doc/refman/8.4/en/).
- [Socket.IO](https://socket.io/docs/v4/), [GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps), [GitHub REST API](https://docs.github.com/en/rest) and [Resend Email API](https://resend.com/docs/api-reference/emails/send-email).
- [Docker Compose](https://docs.docker.com/compose/), [Nginx HTTPS](https://nginx.org/en/docs/http/configuring_https_servers.html), [Prometheus](https://prometheus.io/docs/), [Grafana](https://grafana.com/docs/grafana/latest/) and [Gatus](https://github.com/TwiN/gatus).
- [Jest](https://jestjs.io/docs/getting-started), [Playwright](https://playwright.dev/docs/intro) and [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing).
- Repository references: [Compose services](devops/docker-compose.yml), [deployment commands](devops/Makefile), [environment template](devops/.env.example), [Nginx configuration](devops/nginx/nginx.conf), [Prometheus configuration](devops/monitoring/prometheus.yml), [alert rules](devops/monitoring/alerts.yml), and [frontend verification scripts](apps/frontend/scripts/).

### How AI was used

AI assistants were used to support the team's work through explanations, research, reviews, troubleshooting, and testing assistance. The team remains responsible for understanding, reviewing, and validating the submitted work.

- **Frontend:** assistance with interface design ideas, responsive layouts, and reviewing frontend workflows.
- **Code review:** help identifying potential issues and suggesting improvements to code and configuration.
- **Debugging:** troubleshooting guidance for authentication, navigation, real-time communication, and browser console issues.
- **Technical research:** help finding documentation and comparing technical approaches for the technologies used in DevUP.
- **Learning:** explanations of concepts such as HTTP, HTTPS, Docker, networking, TypeORM migrations, and monitoring.
- **DevOps:** explanations and troubleshooting assistance for Docker Compose, Nginx, HTTPS, monitoring, and backup and restore workflows. Suggestions were checked against the configuration and local test results.
- **Testing:** help preparing test scenarios and interpreting results from application, deployment, and recovery checks.
- **Documentation:** assistance with documentation drafts, including this README, and reviewing their consistency with the subject requirements and project implementation.
