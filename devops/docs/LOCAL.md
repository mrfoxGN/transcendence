# Local deployment

This guide describes the current `devops/docker-compose.yml` stack. Run commands
from the repository root. Pass `--env-file .env` when using Compose directly. This configuration publishes Nginx only on `127.0.0.1`;
remote host/IP selection is not supported. Commands below use the default local ports.

## 1. Configure `.env`

Copy the example only if `.env` does not exist:

```bash
cp -n devops/.env.example .env
```

Set `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `JWT_SECRET`,
`GRAFANA_ADMIN_PASSWORD`, and `GRAFANA_SECRET_KEY`. Generate independent values
for secrets, for example with `openssl rand -hex 32`. Never commit `.env`.
Ports are fixed at 80 and 443; `.env` does not override them.
The bind address remains `127.0.0.1`; see `devops/docker-compose.yml`.
`BACKEND_IMAGE` selects the image shared by Backend and migrations.

MySQL's initial database and account are created only when its data volume is
first initialized. Changing their passwords in `.env` later does not change
existing MySQL accounts. Coordinate credential rotation without deleting data.
GitHub OAuth and token variables are optional until those features are used.

## 2. Start and verify

```bash
docker compose --env-file .env -f devops/docker-compose.yml config --quiet
make up
make status
```

`make up` builds missing Backend and Nginx images and starts the stack. Nginx's
image includes the compiled Frontend files; there is no separate
Frontend container. MySQL
must become healthy before `migrate` runs. The one-shot `migrate` service runs
compiled TypeORM migrations and exits with code 0. Backend starts after that;
Nginx waits for Backend health and certificate preparation. `make up` waits for running services to be ready and preserves named volumes.
Orphan containers from renamed or removed services need manual removal.
`make fclean` removes the currently defined services, their data volumes and service images. The `backup` service also
starts after migration and makes its first snapshot at startup.

The `cert-init` service generates a new self-signed certificate and private key
for `localhost` and `127.0.0.1` every time the job runs, overwriting the old files
without checking them. They live in the ignored `devops/nginx/certs/` directory.
`make up` starts the completed initialization job again and reloads Nginx after
startup so it uses the new files, including when Nginx was already running.
Each newly generated certificate needs fresh trust in browsers/clients; any
clients using the old certificate as a CA need the new certificate instead.
The certificate is valid for 365 days. This is a local self-signed setup.

With the default localhost host and ports:

```bash
curl --cacert devops/nginx/certs/fullchain.pem https://localhost/health
curl -I http://localhost/health
```

The first command should return `{"status":"ok","service":"backend"}`;
HTTP redirects to HTTPS. Ports are fixed. `/health` is a Backend liveness check, not a database query. Verify a
real application operation such as login when database connectivity matters.

Nginx is the only service publishing host ports. Its application HTTPS port
serves Frontend at `/`, Backend routes such as `/api/`, `/auth/`, `/github/`,
`/health`, and `/socket.io/`, and Grafana at `/grafana/`. It redirects `/status`
to `/status/` on the same HTTPS port `443`.
Backend, MySQL, Prometheus, and the exporters have no direct host ports.

## 3. Services and data

| Service | Role |
| --- | --- |
| `mysql` | Stores application database data in `mysql_data`. |
| `migrate` | Runs TypeORM migrations once at container startup, then exits. |
| `backend` | Runs the API and writes uploaded files to `backend_storage`. |
| `nginx` | Serves the built Frontend files directly and handles HTTPS, redirects, API and WebSocket routing. |
| `cert-init` | Prepares the TLS certificate, then exits. |
| `backup` | Saves MySQL and uploaded-file snapshots to the host `./backups/` directory. |
| `prometheus` | Collects metrics and stores them in `prometheus_data`. |
| `grafana` | Displays the provisioned dashboard and stores its local state in `grafana_data`. |
| `node-exporter` | Exposes Linux host CPU, RAM, and filesystem metrics. |
| `cadvisor` | Exposes Docker container resource metrics. |
| `gatus` | Runs eight checks for application and monitoring endpoints. |

The Compose project is named `transcendence`. Its four named volumes are
`mysql_data`, `backend_storage`, `prometheus_data`, and `grafana_data` (prefixed
by the project name in Docker). They persist across container recreation and
`docker compose down`. They are not backups. `./backups/` is a host directory,
not a named volume; it is ignored by Git. Protect it because it contains user
data. Do not use `down -v` when retaining application data.

For backup timing, verification, restore and its limitations, follow
[Backup and restore](BACKUP_AND_RESTORE.md). The current service takes a
snapshot at startup and then every 24 hours while running, using the native
backup image. New dated backup folders have seven-day retention. Other snapshot formats are preserved; see the backup guide for manual import. Backups are local only; notification delivery is not configured.

## 4. Monitoring and alerts

Open `https://localhost/grafana/` with the Grafana administrator credentials
from `.env`. HTTPS uses the fixed port 443.
The provisioned dashboard is **DevUP Monitoring** at
`/grafana/d/devup-devops/monitoring/`. Its seven panels show host CPU, host RAM, host
root disk usage, per-service container RAM, per-service container CPU, Docker
network traffic, and Prometheus scrape-target status. It refreshes every 15
seconds and initially shows the last hour. The dashboard source is
`devops/monitoring/dashboards/devup-monitoring.json`; its provisioning and datasource
files are in `devops/monitoring/`. Persistent dashboard changes should be made in the
source JSON.

Prometheus scrapes itself, Node Exporter, and cAdvisor every 15 seconds, as
specified by `devops/monitoring/prometheus.yml`. It retains samples for seven days by
time; no separate size limit is configured. Grafana queries Prometheus over the
internal monitoring network. The dashboard's `up` panel reports scrape-target
reachability; it does not prove Backend, Frontend, or MySQL application health.
Gatus checks eight endpoints every 30 seconds: Backend `/health`, Frontend
through Nginx HTTPS, the MySQL TCP port, Prometheus `/-/ready`, Grafana
`/grafana/api/health`, Node Exporter `/metrics`, cAdvisor `/healthz`, and its own
`/health` endpoint. The internal Frontend check skips
certificate verification because its Docker hostname is `nginx` while the
self-signed certificate identifies `localhost`. External clients should
still verify the certificate as shown above. A successful TCP connection does not
prove that the Backend can execute a database query.

`devops/monitoring/alerts.yml` currently contains three Prometheus rules:

| Rule | Condition | Pending period |
| --- | --- | --- |
| `HighCPUUsage` | Average host CPU usage above 80% | 5 minutes |
| `HighMemoryUsage` | Host RAM usage above 85% | 5 minutes |
| `HighDiskUsage` | Host root filesystem usage above 85% | 5 minutes |

They use Node Exporter host metrics, which include other workloads on the same
machine. View their state in Grafana under **Alerting → Alert rules**, or in
Prometheus. These are Prometheus rules; Grafana-managed rules and email or
external notification delivery are not configured. The rules do not cover API
error rates, application failures, individual container restarts, or backup
failures. Validate rule syntax with:

```bash
docker compose --env-file .env -f devops/docker-compose.yml exec -T prometheus promtool check rules /etc/prometheus/alerts.yml
```

Gatus gives a status page on `https://localhost/status/` by default.
It reports the eight configured endpoint checks; its configuration is
`devops/monitoring/status/config.yaml`. It does not replace application-level tests.
Gatus does not natively support subpaths. Nginx rewrites its asset/API paths,
manifest and Vue router base only within `/status/`. Its image is pinned because
the router rewrite depends on that frontend bundle. Before upgrading Gatus,
verify the dashboard, endpoint detail navigation, refresh and API under `/status/`.
See [the upstream limitation](https://github.com/TwiN/gatus#exposing-gatus-on-a-custom-path).
The `backup` worker has no HTTP/TCP health endpoint and is not covered by these
checks; inspect its logs and verify archive freshness/recovery separately.
The one-shot `migrate` and `cert-init` jobs are checked through their exit codes
in `make status`, not continuous HTTP probes. A Gatus self-check cannot report
its own outage while Gatus is stopped; that requires a separate observer.

## 5. Routine operations

```bash
make status
make logs
curl --cacert devops/nginx/certs/fullchain.pem https://localhost/health
make backup
```

`make logs` follows Backend and Nginx logs. Static Frontend requests appear in
Nginx logs. To inspect a particular
service, use `docker compose --env-file .env -f devops/docker-compose.yml logs --tail=100 SERVICE`.
Backend, Nginx and MySQL use Docker `json-file` log rotation: `max-size: "10m"`
and `max-file: "3"`, approximately 30 MB per container. Docker rotates the active
file and removes the oldest files when the limit is reached. These settings
apply to stdout/stderr logs, not application files written inside a container
or database data. Other services retain their existing logging settings. Nginx writes access logs to stdout using the currently configured format in
`devops/nginx/nginx.conf`. Do not assume query parameters are redacted.
Backend logging remains owned by the Backend team.

Run Make commands from the repository root. `make restart` stops and starts the
whole stack without rebuilding. `make up` builds Backend and Nginx once, then
starts services with `up --wait`; migrations reuse the Backend image.
Replacing containers briefly interrupts affected connections. Check `https://localhost/health` after deployment for HTTPS liveness. The deployment uses `devops/docker/frontend.Dockerfile` and
`devops/nginx/nginx.conf`, with one Nginx container. There are no separate Frontend-specific Nginx configurations or
TLS entrypoint scripts. Follow
[Release and rollback](RELEASE_AND_ROLLBACK.md) before versioned releases or
database schema changes. `make restore BACKUP=YYYY-MM-DDTHH-MM-SSZ` restores the
selected local snapshot immediately without a confirmation prompt; see the backup guide before using
it. `make down` and `make clean` remove this Compose project's containers and
networks while preserving volumes and images. **`make fclean` also deletes
volumes and service images, including database and uploaded-file data. `make re`
runs `fclean` before building and starting again.** Host files such as `.env`,
certificates and `backups/`, and Docker build cache are preserved.

Nginx upstream hostnames are resolved at startup/reload. After replacing an
upstream container with a different IP, test and reload Nginx:

```bash
docker compose --env-file .env -f devops/docker-compose.yml exec -T nginx nginx -t
docker compose --env-file .env -f devops/docker-compose.yml exec -T nginx nginx -s reload
```

This guide records the current configuration, not a guarantee that every
feature has passed an end-to-end test on a new host. Verify HTTPS, login,
Frontend flows, backup archives, and restore against the deployment you run.
