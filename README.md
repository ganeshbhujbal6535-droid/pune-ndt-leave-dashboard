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
