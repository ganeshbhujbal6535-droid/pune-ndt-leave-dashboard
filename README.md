# Pune NDT Services ERP

Integrated owner-only ERP for Pune NDT Services.

## Current production baseline
- Supabase project: Pune NDT Services leave
- Existing modules: Owner login, employee master, leave approvals, leave balances and WhatsApp leave webhook
- Preserve current production data and existing leave workflows.
- Do not run destructive SQL or deploy a replacement of existing Edge Functions without explicit review.

## ERP delivery plan
1. Verify and document backups, current database schema, RLS, auth owner identity, Edge Functions, Storage and hosting.
2. Add modules through additive, reversible migrations.
3. Implement and test owner-only authorization in both UI and server-side functions.
4. Modules: HR, attendance, shifts, overtime, leave, RT job register, film incentives, payroll, advances, expenses, accounts, quotations, PO, invoices, GST/TDS, inventory, RT reports, QC/reshoots, document register and owner dashboard.
5. Test all workflows and calculations before production release.

## Safety notes
- Never commit passwords, service-role keys, WhatsApp tokens or other secrets.
- Browser code must use publishable Supabase key only.
- Privileged actions must be authenticated and owner-authorized server-side.
- Keep employee leave and attendance data private.

## Encrypted Google Drive backup automation
A daily GitHub Actions workflow is provided at `.github/workflows/supabase-backup.yml`.
It creates a PostgreSQL custom-format dump, encrypts it with GPG AES-256, uploads it to a dedicated Google Drive folder, and prunes daily archives older than 30 days and monthly archives older than 12 months. It does not alter the Supabase database.

Required GitHub Actions repository secrets (never commit these):
- `SUPABASE_DB_URL` — database connection string from Supabase Database settings (use the direct or session-pooler URI and URL-encode special characters).
- `BACKUP_ENCRYPTION_PASSPHRASE` — strong unique passphrase; store it separately in a password manager.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` — OAuth credentials with Google Drive file access.
- `GOOGLE_DRIVE_FOLDER_ID` — dedicated Drive folder ID.

The workflow is not operational until all secrets are configured. Run it manually once, verify the encrypted archive exists in Drive, then perform a restore drill into a separate non-production Supabase project. Never store the encryption passphrase beside the backup.

## Vehicle expiry WhatsApp alerts
- New migration: `database/013_vehicle_expiry_alerts.sql`.
- New Edge Function: `supabase/functions/vehicle-expiry-alerts/index.ts`.
- Daily GitHub Actions workflow: `.github/workflows/vehicle-expiry-whatsapp.yml` (08:10 IST).
- Alerts are sent to the owner only for 30, 15, 7 and 0 days remaining, using an approved WhatsApp Business template with four body placeholders: vehicle number, document type, expiry date and status.
- The alert log deduplicates each vehicle/document/expiry/stage and records sent/failed outcomes.

Required GitHub Actions secrets: `SUPABASE_URL`, `PNS_AUTOMATION_SECRET`.
Required Supabase Edge Function secrets: `SUPABASE_URL`, `PNS_SERVICE_ROLE_KEY`, `PNS_AUTOMATION_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `PNS_OWNER_WHATSAPP` (E.164 digits), `PNS_VEHICLE_EXPIRY_TEMPLATE` (approved Meta template name), and optionally `PNS_WHATSAPP_TEMPLATE_LANGUAGE` and `META_GRAPH_API_VERSION`.

Apply migrations 011, 012 and 013 in order only after the existing production database has a verified restorable backup. Deploy the new Edge Function only after configuring its secrets and confirming the approved WhatsApp template exists. This workflow is intentionally not active until those setup steps and a successful manual test are completed.

## Restore drill
A guarded restore script is available at `scripts/restore-drill-nonproduction.sh`. It requires `RESTORE_TARGET_CONFIRM=NON_PRODUCTION`, refuses the known production project ref, decrypts the selected archive and restores it with `pg_restore` into the supplied target database. Use only a newly created, separate staging Supabase project. The script deliberately does not accept the production project ref.
Backup script also uploads a SHA-256 checksum file and paginates the Drive retention listing.
