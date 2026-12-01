# ADK Hotel OS production operations

## Deployment topology
- Put a managed TLS reverse proxy/load balancer in front of the frontend and API.
- Expose only the frontend publicly. Route the configured API hostname to the backend.
- Keep PostgreSQL on the private Docker network; never publish port 5432.
- Use a managed secrets store for JWT, database and provider credentials. Do not commit populated environment files.
- Configure the host Nginx TLS reverse proxy using `ops/nginx/hotel-os.conf`; provision and renew certificates for both frontend and API hostnames. The Compose ports bind to localhost only.
- Deploy with: `docker compose --env-file .env.production -f docker-compose.production.yml up -d --build`.

## First deployment
1. Provision persistent encrypted storage or managed PostgreSQL with point-in-time recovery.
2. Create a unique production database user and strong password; restrict access to the backend.
3. Configure database, JWT, browser origin and public API URL.
4. Deploy; the backend runs `prisma migrate deploy` before starting.
5. Verify `/health` and `/health/ready`; readiness checks PostgreSQL connectivity.
6. Create the first Super Admin using an approved bootstrap procedure. Do not enable public staff registration.
7. Configure provider endpoints and inject each provider token/webhook secret into the backend secret manager.
8. Register webhook URLs with vendors and validate signature format against their official documentation before production traffic.

## Backups and recovery
- The Compose backup runner executes `ops/backup-postgres.sh` immediately and then every 24 hours. It writes encrypted dumps and SHA-256 checksums to the persistent backup volume. Set `BACKUP_S3_BUCKET`, `AWS_DEFAULT_REGION` and a dedicated least-privilege AWS identity to upload both artifacts off-host; without the bucket setting, backups remain only on the local Docker volume.
- Set a separate `BACKUP_ENCRYPTION_KEY`; never store it beside the database.
- Retain daily backups for at least 30 days, plus monthly copies according to legal obligations.
- Enable PostgreSQL point-in-time recovery/WAL archiving where available.
- Perform isolated restore drills quarterly. A successful dump is not a verified recovery.
- Before restoring, verify the matching `.sha256` file with `sha256sum -c`. For encrypted archives, decrypt with the same separately stored key using `openssl enc -d -aes-256-cbc -pbkdf2 -in backup.sql.gz.enc -out backup.sql.gz -pass env:BACKUP_ENCRYPTION_KEY`, then decompress and restore with `gunzip -c backup.sql.gz | psql "$RESTORE_DATABASE_URL"`. Never restore over production during a drill.
- Alert on missed runs, unexpected file size, stale backups and failed off-host replication.

## Monitoring and incident response
- Start the optional monitoring stack with `docker compose --profile monitoring --env-file .env.production -f docker-compose.production.yml up -d`; it includes Prometheus HTTP probes, Blackbox Exporter, Alertmanager webhook routing and Grafana. Set `ALERT_WEBHOOK_URL` to a secured incident/webhook receiver and `GRAFANA_ADMIN_PASSWORD` before startup. Grafana is bound to localhost port 3300, Prometheus to 9090 and Alertmanager to 9093; expose them only through an authenticated VPN/reverse proxy if remote access is required.\n- Prometheus rules alert on API/frontend unavailability and slow probes. Configure a real external webhook receiver and test alert delivery during staging; no external monitoring account or receiver is provisioned by the repository.\n- Container health checks cover API-to-database readiness; alert on unhealthy/restarting containers.
- Collect application stdout/stderr centrally; redact credentials, tokens, payment data and guest PII.
- Alert on 5xx rate, latency, login failures, webhook signature failures, payment failures, database saturation, disk use and backup age.
- Keep trace IDs from API responses for incident investigation. Avoid logging full request bodies.
- Rotate JWT/provider secrets after compromise; revoke sessions and disable affected integrations.
- Document TLS renewal, DNS and rollback procedures with the hosting provider.

## Provider adapter contract
The repository includes generic HTTPS adapter routes and signed webhook processing. It is not a vendor-certified connector. Each vendor still requires an agreed payload/API contract, live credentials, webhook signature details, retries, idempotency, sandbox verification and merchant approval. Do not activate placeholder credentials.

## Release gates
This branch was intentionally not built or tested per the project owner's instruction. Before production, run Prisma migration validation, typecheck/build, unit/integration/e2e tests, dependency/container scans, restore drills, security review and a staging pilot. Provision a real TLS reverse proxy, scheduled backup runner and monitoring/alert destinations; a repository commit cannot provision those external services.