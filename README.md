*This project has been created as part of the 42 curriculum by khhihi, anguenda, ntahadou, mbenjbar, elkharti.*

# DevUP — ft_transcendence

## Description

DevUP is a collaborative workspace for software teams. It brings planning, communication, documents, and repository activity into one web application. Teams organize work through a backlog, Kanban board, projects, and milestones, then follow progress through activity feeds and analytics.

The application includes account registration and email verification, email-based two-factor authentication, workspace membership and invitations, live workspace chat and direct messages, friendships, file sharing, notes, notifications, and GitHub repository integration. The interface supports English, French, and Spanish, light and dark themes, and responsive layouts.

Docker Compose runs the application with HTTPS, persistent MySQL and uploaded-file storage, monitoring, a status page, and automatic backups. This repository currently targets a **localhost deployment**.

## Team Information

All five members contribute as developers in addition to their coordination roles.

| 42 login | Assigned roles | Responsibilities |
| --- | --- | --- |
| `khhihi` | Product Owner; Backend Developer | Define product priorities and acceptance expectations; implement authentication, task workflows, notes, messaging, and related tests. |
| `anguenda` | Tech Lead; Backend Developer | Coordinate architecture and technical integration; implement the API and database foundation, workspace access, files, notifications, and GitHub integration. |
| `ntahadou` | Frontend Developer | Build the interface and shared design system; integrate API workflows, responsive layouts, themes, translations, and browser checks. |
| `mbenjbar` | Full-stack Developer | Integrate chat and social features; improve task workflows, avatars, file filtering, account flows, and cross-layer fixes. |
| `elkharti` | Project Manager; DevOps Developer | Coordinate progress and integration; maintain containers, deployment, HTTPS, monitoring, backups, recovery, and deployment documentation. |

## Project Management

Work is distributed by domain: Frontend and interface integration, Backend and data rules, shared feature fixes, and DevOps. The PO coordinates product priorities, the Tech Lead coordinates architecture, and the PM follows progress and blockers. Features are integrated through Git branches and commits into `main`.

Work was tracked through numbered feature tasks and Git branches/commits. GitHub hosts the repository and change history. Swagger documents the current HTTP API. Historical planning documents are omitted from this submission branch.

The team communicates through **Discord**. Meetings are held when an important discussion, coordination issue, or blocker requires the team to gather; there is no fixed meeting day or recurring schedule.

## Instructions

### Prerequisites

- Git to clone the repository.
- Docker Engine and Docker Compose plugin **v2.24 or newer**, with a running Docker daemon.
- GNU Make.
- Free local ports **80, 443, and 8443**.
- Internet access for the first image pull/build and for external email or GitHub services.
- A browser that can accept or trust the local self-signed HTTPS certificate.

The monitoring mounts target **Linux with rootful Docker**. Rootless Docker or Docker Desktop may require different host paths; host metrics under Docker Desktop refer to its Linux VM. Local Node.js is unnecessary for the containerized launch. Optional local development checks require Node.js **22** and npm.

### 1. Get the project and configure the environment

```sh
git clone https://github.com/mrfoxGN/transcendence.git
cd transcendence
cp -n devops/.env.example .env
chmod 600 .env
```

If the repository already exists, use its directory and preserve your existing `.env`. Edit the root `.env` before starting:

| Variables | Configuration |
| --- | --- |
| `DB_NAME`, `DB_USER` | Application database and dedicated database account. |
| `DB_PASSWORD`, `DB_ROOT_PASSWORD` | Set different, nonempty database passwords. |
| `JWT_SECRET` | Set a long, random signing secret. |
| `GRAFANA_ADMIN_USER`, `GRAFANA_ADMIN_PASSWORD` | Monitoring administrator account; choose a nonempty password. |
| `GRAFANA_SECRET_KEY` | Set a separate random Grafana encryption secret. |
| `BACKEND_IMAGE` | Backend image tag; the supplied default is suitable for a local build. |
| `AUTH_PUBLIC_URL` | Use `https://localhost` for this deployment. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `AUTH_EMAIL_FROM` | Configure the email provider and verified sender for verification, password reset, and email 2FA. Use the verified sender for the sender fields. |
| `GITHUB_OAUTH_CLIENT_ID`, `GITHUB_OAUTH_CLIENT_SECRET` | Credentials from a GitHub OAuth App, required for repository connection. |
| `GITHUB_OAUTH_CALLBACK_URL` | Set to `https://localhost/github/callback` and register that same callback in GitHub. |
| `GITHUB_OAUTH_FRONTEND_URL` | Set to `https://localhost`. |
| `GITHUB_TOKEN_ENCRYPTION_KEY` | A Base64-encoded random 32-byte key for stored GitHub tokens. |

For example, if OpenSSL is installed, `openssl rand -hex 32` generates a random secret and `openssl rand -base64 32` generates a suitable GitHub encryption key. Generate separate values for separate secrets. Never commit `.env`, private keys, or backups.

Email delivery and GitHub authorization require valid external credentials. Leaving them blank does not provide working email or GitHub flows. The application uses local accounts for sign-in; **GitHub repository authorization is not GitHub sign-in**.

Ports are fixed in the current Compose/Nginx configuration. Changing port-like variables in `.env` alone does not change these bindings. Nginx publishes only on `127.0.0.1`; Backend and MySQL have no published host ports.

### 2. Build and launch

Run Make commands from the repository root:

```sh
make up
make status
```

`make up` builds Backend and Nginx, including the Frontend assets, then starts the stack. MySQL must become healthy before the one-shot migration service runs. Backend starts after migrations succeed. A certificate initialization job generates the local certificate.

| URL | Purpose |
| --- | --- |
| [https://localhost/](https://localhost/) | Application; register an account and create a workspace. |
| [https://localhost/health](https://localhost/health) | Backend HTTP health response. This alone does not verify database operations. |
| [https://localhost/grafana/](https://localhost/grafana/) | Grafana; sign in with the Grafana credentials from `.env`. |
| [https://localhost:8443/](https://localhost:8443/) | Gatus status page; `/status` redirects here. |
| [https://localhost/api/api](https://localhost/api/api) | Swagger API reference. The doubled `api` comes from the proxy prefix and Backend documentation route. |

Accept or trust the self-signed certificate for local testing. Certificate regeneration can require trusting it again. HTTP port 80 redirects to HTTPS.

### 3. Manage the stack

| Command | Behavior |
| --- | --- |
| `make build` | Build Backend and Nginx, including Frontend. |
| `make restart` | Stop and start services without rebuilding application images. |
| `make logs` | Follow Backend and Nginx logs. |
| `make stop` | Stop containers. |
| `make down` or `make clean` | Remove containers and networks; retain named volumes and images. |
| `make fclean` | Delete project containers, networks, named volumes, and service images. |
| `make re` | Run `fclean`, then rebuild and start. |

**`fclean` and `re` erase the database and uploaded files stored in named volumes.** The local `.env`, certificate directory, and host `backups/` directory are separate and remain on disk.

### 4. Backup and restore

The pinned `databack/mysql-backup` image dumps MySQL. Its post-backup hook, `devops/scripts/backup-files.sh`, copies the uploaded-file volume with `cp -a`. Each completed snapshot has this structure:

```text
backups/<timestamp>/
  mysql.tgz
  files/
```

The database needs dump/import; do not copy its live data directory. The file copy preserves ownership and permissions.

**Automatic schedule:** Backup starts after migrations, takes an immediate snapshot, then repeats every 1440 minutes (24 hours) while Docker and the host remain running. No host cron configuration is required. Restarting Backup resets the interval and takes another immediate snapshot. The image supplies `NOW` to the hook and database filename pattern, so both use the same folder. The hook removes timestamp-named folders older than seven days by modification time. Native seven-day archive retention also applies to older root-level database archives.

Inspect backup results and errors:

```sh
docker compose --env-file .env -f devops/docker-compose.yml logs --tail=50 backup
```

**Manual backup:**

```sh
make backup
```

This runs the same dump and file-copy workflow once. Avoid overlapping it with automatic backups, deployments, or migrations. Database and file snapshots are not atomic. For a coordinated manual snapshot with healthy MySQL, stop Backend and the scheduled worker, take the backup, then start both again:

```sh
docker compose --env-file .env -f devops/docker-compose.yml stop backend backup
make backup
docker compose --env-file .env -f devops/docker-compose.yml up -d backend backup
```

Restarting the worker creates another immediate snapshot. Use only completed folders containing both a valid `mysql.tgz` and `files/`; a failed operation can leave an incomplete folder. Protect `backups/`, which contains private data and can contain root-owned files. The dump includes routines; trigger backup is not enabled.

**Restore:** with healthy MySQL, select an existing completed folder name, without the `backups/` prefix:

```sh
make restore BACKUP=2026-11-30T12-00-00Z
```

Replace the example timestamp with your selected folder. There is **no confirmation prompt or archive precheck**. Make stops Backend and scheduled Backup, imports `<folder>/mysql.tgz`, copies `<folder>/files/.` into the uploads volume, and restarts both services only if both operations succeed. Restarting Backup creates another snapshot.

Restore runs in place: matching files are overwritten, files absent from the backup are not deleted, and unrelated database tables can remain. It is not transactional; failure can leave partially recovered data and services stopped. Inspect the error before restarting or retrying.

### 5. Disaster recovery procedures

1. Inspect `make status` and service logs. Preserve surviving data, volumes, and logs. Do not run `make fclean` or `make re` while investigating.
2. If only a container failed and its volume is intact, restart the affected service and verify it before deciding to restore.
3. Select a known-good, completed backup. Check its date and contents: a startup snapshot taken after data loss may contain an empty database. Keep a copy of surviving data before overwriting it.
4. Confirm that the application version and database schema are compatible with that snapshot. Rehearse recovery in an isolated environment when data matters.
5. If the stack is missing, recreate it with `make up`. This runs migrations and creates a startup backup; keep using your selected earlier snapshot. Run `make restore BACKUP=<timestamp>` as described above.
6. Verify HTTPS liveness, then log in with an expected recovered account, inspect expected records, and open a recovered uploaded file:

```sh
curl --cacert devops/nginx/certs/fullchain.pem https://localhost/health
```

`/health` alone does not prove database or file recovery. A failed restore does not roll back changes already applied.

**Recovery limits:** backups remain on the local disk, so losing that disk also loses the snapshots. Whole-machine recovery needs a separate copy of backups and private configuration. MySQL system accounts, `.env`, TLS keys, application images, Grafana state, and Prometheus history are not included. No off-machine backup or backup-failure notification is configured. The Make restore target accepts dated folders; older MySQL-only archives do not recover uploaded files.

### Optional development checks

These run from the repository root and require local Node.js 22 and npm:

```sh
npm --prefix apps/backend ci
npm --prefix apps/backend run build
npm --prefix apps/backend test -- --runInBand
npm --prefix apps/frontend ci
npm --prefix apps/frontend run check
npm --prefix apps/frontend run build
```

Builds and tests serve different purposes; a successful build does not imply that every test or module requirement passes. Check the current results before submission. For lint inspection without modifying Backend source, run ESLint without `--fix`; the package's `lint` script includes automatic fixes.

## Technical Stack

| Layer | Technologies | Reason for the choice |
| --- | --- | --- |
| Frontend | React 19, TypeScript, Vite | Component-based interfaces, typed API integration, and a static production build. |
| Interface | Shared design system, dnd-kit, Tiptap, Lucide icons | Reusable controls, Kanban drag and drop, rich-text editing, and consistent icons. |
| Backend | NestJS, TypeScript, class-validator, Swagger | Domain modules, dependency injection, request validation, and generated API documentation. |
| Database | MySQL 8.4, TypeORM, mysql2 | Relational constraints and transactions for workspace data; entities and migrations keep application and schema changes coordinated. |
| Authentication | JWT, Argon2, email verification and email 2FA | Signed sessions, password hashing, and additional account verification. |
| Real-time communication | Socket.IO and socket.io-client | Workspace/direct messaging, event delivery, and reconnect handling. |
| Integrations | GitHub OAuth/API; Resend email API | Repository access and transactional verification/recovery messages. |
| Deployment | Docker, Compose, Node.js 22 runtime, Nginx | Reproducible builds, persistent storage, HTTPS, and one browser-facing entry point. |
| Monitoring | Prometheus, Grafana, node-exporter, cAdvisor, Gatus | Host/container metrics, dashboards, threshold alerts, and service status visibility. |
| Recovery | Pinned databack/mysql-backup image; file-copy hook | Automatic database dumps, uploaded-file copies, retention, and manual recovery. |

### Deployment structure

```text
Browser -> Nginx HTTPS
              |-- React static assets and SPA routes
              |-- NestJS HTTP API and Socket.IO -> MySQL
              |-- Grafana -> Prometheus -> node-exporter / cAdvisor
              `-- /status redirect -> Gatus on HTTPS port 8443

Backup -> MySQL dump + uploaded-file copy -> local backups/
```

Backend and migrations use the same runtime image, with different commands. The Backend build compiles TypeScript, removes development dependencies, and copies runtime files into a final image running as `node`. Nginx serves the compiled Frontend directly; there is no second Frontend Nginx container.

Compose separates application, internal database, and internal monitoring networks. Named volumes persist MySQL data, uploaded files, Prometheus data, and Grafana data. Backend, Nginx, and MySQL logs use bounded Docker log rotation.

Prometheus collects host/container metrics and evaluates CPU, RAM, and disk-usage rules. Grafana provisions dashboards and a Prometheus data source. Gatus checks Backend, Frontend, MySQL TCP connectivity, Prometheus, Grafana, node-exporter, cAdvisor, and itself. Threshold alerts are visible in the monitoring system; external email notifications are not configured.

## Database Schema

The [migrations](apps/backend/src/database/migrations/) define the actual schema. Most identifiers are UUIDs stored as `CHAR(36)`. Timestamp columns generally use `DATETIME(6)`; deadlines can use `DATE`; settings and event metadata can use `JSON`. Soft-deleted records use nullable deletion timestamps.

| Domain / main tables | Key fields and relationships |
| --- | --- |
| `users` | UUID `id`; unique `username` (`VARCHAR(50)`) and `email` (`VARCHAR(320)`); `password_hash` (`VARCHAR(255)`); avatar, account status, theme, token version, and email/2FA fields. |
| Workspaces, memberships, invitations | A workspace references its owner. Membership joins a user to a workspace, with a unique workspace/user pair. Invitations reference a workspace and recipient and track acceptance state. |
| Tasks, assignments, dependencies | Tasks belong to a workspace. Assignments join tasks to users; dependencies join tasks to other tasks. Comments and status history reference their task. |
| Projects, milestones, task links | Projects and milestones organize workspace planning; linking records associate tasks with projects. Workspace Kanban settings hold workflow configuration. |
| `chat_messages` | Workspace and sender references, message content, timestamps, and optional attachment/reply information. |
| `direct_conversations`, `direct_messages`, `friendships` | Conversations pair users and track read positions; messages reference a conversation and sender. Friendships record users and request/acceptance state. |
| Files and `notes` | Files reference workspace, uploader, and optionally a task; metadata stores name, MIME type, byte size, and storage key. Actual bytes live in the storage volume. Notes contain workspace/creator references, `title` (`VARCHAR(200)`), `content` (`LONGTEXT`), pin state, and timestamps. |
| Activities, notifications, preferences, watchers | Activities describe workspace events. Notifications reference recipients; preferences and task subscriptions govern supported notifications. |
| GitHub accounts, repositories, commits, links | Accounts store connection data and encrypted access tokens. Repositories belong to workspaces; synced commits reference repositories, and links associate repositories with tasks. |

For example, a user joins a workspace through membership, creates a task in that workspace, and uploads a file whose metadata references the workspace/task. Removing a container does not remove those records or bytes while the corresponding volumes remain.

## Features List

This lists implemented workflows. Availability of a feature does not automatically establish completion of every related subject module; remaining module checks are listed below.

| Feature | Functionality | Contributors |
| --- | --- | --- |
| Accounts and security | Registration, login/logout, profile editing, avatars, email verification, password recovery, token revocation, and email 2FA. | `khhihi`, `anguenda`, `mbenjbar`, `ntahadou` |
| Organizations | Create/update workspaces, manage membership and invitations, archive/restore workspaces, and enforce workspace-scoped access. | `anguenda`, `ntahadou`, `mbenjbar` |
| Task planning | Backlog, assignments, dependencies, comments, workflow transitions, Kanban, calendar, and saved views. | `khhihi`, `anguenda`, `mbenjbar`, `ntahadou` |
| Projects and milestones | Group tasks, manage milestones, and follow progress and deadlines. | `anguenda`, `mbenjbar`, `ntahadou` |
| Chat and social | Live workspace chat, direct conversations, message history/replies, read state, and friend requests/list management. | `khhihi`, `anguenda`, `mbenjbar`, `ntahadou` |
| Files and notes | Upload/download/delete files, browse and filter file lists, and create/edit/pin notes. | `anguenda`, `khhihi`, `mbenjbar`, `ntahadou` |
| Notifications and activity | Notification inbox/preferences, supported task and invitation events, task watching, and workspace activity. | `anguenda`, `ntahadou`, `khhihi` |
| Analytics | Workspace workload, progress trends, task-stage history, and visual planning summaries. | `ntahadou`, `anguenda`, `mbenjbar` |
| GitHub integration | Authorize a GitHub connection, connect repositories, browse branches/commits, and manually synchronize repository data. | `anguenda`, `ntahadou` |
| Interface | Reusable components, responsive views, themes, English/French/Spanish translations, and accessibility checks. | `ntahadou`, `mbenjbar` |
| Deployment and operations | Container builds, migrations, HTTPS proxying, persistent volumes, log rotation, monitoring, status checks, and backup/restore. | `elkharti`; integration fixes by `mbenjbar` |

## Modules

The mapping below follows the subject's module categories. **Major = 2 points; Minor = 1 point.** It describes the implemented scope, not a guaranteed evaluation result. Mandatory containerization and HTTPS are not counted as additional modules. A feature is counted only once in this table.

### Implemented module scope

| Module | Type | Points | Implementation and justification | Contributors |
| --- | --- | ---: | --- | --- |
| Frontend and Backend frameworks | Major | 2 | React builds the interface; NestJS structures the API. Counted together rather than again as two separate minor modules. | `ntahadou`, `anguenda`, `khhihi`, `mbenjbar` |
| Real-time features | Major | 2 | Socket.IO delivers workspace/direct messages and updates connected clients, with reconnect/history handling. | `anguenda`, `khhihi`, `mbenjbar`, `ntahadou` |
| User interaction | Major | 2 | Chat, user profiles, and friend request/list/removal workflows support interaction between accounts. | `mbenjbar`, `khhihi`, `anguenda`, `ntahadou` |
| ORM | Minor | 1 | TypeORM maps relational data and applies versioned MySQL migrations. | `anguenda`, `khhihi`, `mbenjbar` |
| Custom design system | Minor | 1 | Shared colors, typography, icons, and more than ten reusable controls: buttons, inputs, badges, avatars, panels, drawers, dialogs, menus, tabs, tooltips, and filters. | `ntahadou` |
| Multiple languages | Minor | 1 | English, French, and Spanish catalogs and a language selector provide three interface languages. | `ntahadou` |
| Organization system | Major | 2 | Workspaces group users and scoped tasks/projects, with creation, updates, membership management, and access checks. | `anguenda`, `mbenjbar`, `ntahadou` |
| Two-factor authentication | Minor | 1 | Email challenge after credentials, verification/expiry checks, and account enablement flow. Requires configured email delivery. | `khhihi`, `mbenjbar`, `ntahadou` |
| User activity analytics | Minor | 1 | Workspace charts and summaries expose workload, progress, and task-stage activity. | `ntahadou`, `anguenda`, `mbenjbar` |
| Prometheus and Grafana monitoring | Major | 2 | Exporters, metric collection, provisioned dashboards, threshold rules, and authenticated Grafana access. | `elkharti` |
| Health checks, status, backups and disaster recovery | Minor | 1 | Compose health checks, Gatus, scheduled MySQL/file backups, retention, and a documented restore workflow. | `elkharti` |
| **Total implemented scope** | **5 Major + 6 Minor** | **16** | **Subject minimum: 14 points. Final acceptance depends on demonstrating each full module.** | |

### Custom module proposal: GitHub repository integration

**Proposed Major module: 2 additional points, subject to acceptance as a custom module.** This would bring the proposed total to **18**, but is kept separate from the 16-point mapping above.

The integration brings repository context into workspace planning instead of requiring users to switch applications. It includes OAuth authorization for repository access, encrypted token storage, workspace permissions, repository/task associations, branch and commit browsing, and manual synchronization. Its complexity crosses external authentication, persistent data, access control, API pagination, and Frontend integration. Contributors: `anguenda` and `ntahadou`.

This is a custom integration proposal, **not** the remote OAuth sign-in module: users do not sign in to DevUP with GitHub.

### Related features not included in that total

| Candidate module | Remaining evidence or work before claiming its full points |
| --- | --- |
| File upload and management | Confirm actual server-side content/type validation for supported images and documents, consistent client checks, and complete file-management behavior. Previous tests found a disguised-image acceptance issue and a missing rename route. Retest after fixes. |
| Advanced search | Demonstrate filtering, sorting, and pagination over the complete collection. Filtering only the currently loaded page does not establish this requirement. |
| Complete notifications | Verify coverage of all creation, update, and deletion actions required by the module, rather than only selected events. |
| Standard user management | Account/profile features exist; verify every criterion, including friends' online status, before adding this separate module. |
| Accessibility compliance | Automated checks exist; full WCAG 2.1 AA and screen-reader/manual navigation verification require additional evidence. |
| Additional browsers | Previous checks covered Chromium and Firefox. The subject asks for at least two additional browsers; complete and document that scope before counting it. |
| Public API | Swagger documentation and internal API routes alone do not satisfy a public API with API-key security, rate limiting, and the required endpoint coverage. |

No points are claimed here for SEO/SSR, a game, microservices, ELK, or OAuth sign-in.

## Individual Contributions

### khhihi — Product Owner / Backend

Contributed task rules and dependencies, notes, direct messaging, and authentication workflows, including verification, password recovery, 2FA, and logout/token revocation. Related tests cover accepted and rejected authentication/task flows. A recurring challenge was making session invalidation apply to both HTTP and existing chat connections; the implementation combines token-version checks with session disconnection.

### anguenda — Tech Lead / Backend

Established the NestJS/MySQL foundation, entities and migrations, workspace ownership/membership and invitations, file management, notifications, activity, and GitHub repository integration. Shared API contracts and integration work connect these domains to the interface. GitHub credentials required protected storage and controlled synchronization; encrypted tokens and an explicit manual sync flow address those concerns.

### ntahadou — Frontend

Built the application interface and shared design system, onboarding, workspace navigation, board/task editing, projects, analytics, files/notes views, notifications, chat, and GitHub views. Added responsive behavior, themes, translations, and browser/accessibility checks. API integration and real-time updates required preserving task placement and avoiding duplicate messages while history and live events are reconciled.

### mbenjbar — Full-stack

Contributed chat and social integration, Kanban/task/calendar fixes, workspace context in chat, avatar upload fixes, 2FA integration fixes, file filtering, and task/project deletion fixes. Also contributed deployment integration adjustments, including MySQL startup timing. These changes address practical mismatches between UI expectations, Backend responses, and service startup behavior.

### elkharti — Project Manager / DevOps

Organized deployment under `devops/`; maintained Docker builds, Compose dependencies, the shared Backend/migration image, networks, volumes, and the Make interface. Configured Nginx SPA/API/Socket.IO routing, HTTPS certificates, log rotation, monitoring dashboards/rules, Gatus checks, and backup/restore documentation and tests.

Deployment challenges included running migrations after compilation, keeping uploads after container recreation, and routing static pages and API requests through one Nginx. Compiled migration paths, a persistent storage volume, and explicit proxy/SPA locations address these issues. Recovery testing checks database content and uploaded files instead of relying solely on `/health`.

## Current Limitations and Verification

This README is documentation, not a fresh full-system test report. Builds, unit tests, browser tests, recovery checks, and external integrations should be rerun on the submitted revision.

Known review areas include Backend graceful shutdown, remaining Backend test/lint failures and dependency advisories, the upload issues listed above, complete API-error/restart monitoring, and the manual checks needed for unclaimed modules. Do not interpret the presence of monitoring or `/health` as proof that all application workflows pass.

Backups are local, and database/file snapshots and restores are not atomic. Restore is an in-place recovery operation, not an exact removal of all data absent from a snapshot. Follow the disaster recovery procedures above before using it on important data.

## Repository Layout

```text
apps/backend/              NestJS source, migrations, and tests
apps/frontend/             React source, assets, and browser checks
devops/docker/             Application Dockerfiles
devops/docker-compose.yml  Services, networking, storage, and dependencies
devops/nginx/              Proxy configuration and local certificates
devops/monitoring/         Prometheus, Grafana, Gatus, dashboards, and rules
devops/scripts/            Deployment and backup helpers
backups/                   Local ignored backup folders
Makefile                   Root entry point for DevOps commands
.env                       Local ignored configuration and secrets
```

## Resources

- [React](https://react.dev/learn), [TypeScript](https://www.typescriptlang.org/docs/), and [Vite](https://vite.dev/guide/): components, types, and Frontend builds.
- [NestJS](https://docs.nestjs.com/), [TypeORM](https://typeorm.io/), and [MySQL](https://dev.mysql.com/doc/): API structure, persistence, and database behavior.
- [Socket.IO](https://socket.io/docs/v4/): events, connections, and reconnect behavior.
- [Docker Compose](https://docs.docker.com/compose/) and [Nginx HTTPS configuration](https://nginx.org/en/docs/http/configuring_https_servers.html): service orchestration, proxying, and TLS.
- [Prometheus](https://prometheus.io/docs/introduction/overview/), [Grafana](https://grafana.com/docs/grafana/latest/), and [Gatus](https://github.com/TwiN/gatus): metrics, visualization, and service checks.
- [GitHub OAuth Apps](https://docs.github.com/en/apps/oauth-apps) and [Resend](https://resend.com/docs): repository authorization and email delivery.
- [DevOps overview](devops/README.md); backup, restore, and disaster-recovery procedures are included in the Instructions section above.

### AI use

AI was used to explain technical concepts, find relevant documentation and sources, suggest test cases, and help run and interpret checks. This support covered application/API behavior, Docker, Nginx, TLS, monitoring, and backup/restore. AI also assisted with some code, scripts, configuration changes, and documentation.

The team remains responsible for understanding, reviewing, testing, and explaining the submitted implementation. AI suggestions and test results must be checked against the actual application and the subject's requirements.
