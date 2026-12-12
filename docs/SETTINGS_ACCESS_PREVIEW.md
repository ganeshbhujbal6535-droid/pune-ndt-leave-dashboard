# Settings & Access Preview

## Included
- Company profile defaults for Pune NDT Services.
- RT report, invoice, quotation and employee ID prefix previews.
- GST, TDS, place-of-supply and currency defaults.
- English/Marathi language selection, financial year and OT threshold.
- Owner-only access intent and backup/data-protection checklist.
- Module integration readiness summary.

## Safety and current limitations
- This screen is a UI preview. Settings remain in browser component state and are not persisted.
- No production database schema, records, authentication settings or policies were changed.
- Document numbers must be allocated server-side with database uniqueness constraints.
- Owner-only access must be enforced by Supabase Auth, server-side authorization and RLS; hiding UI controls is not security.
- GST/TDS values are defaults only, not tax advice or a statutory tax engine.
- Backup/restore is a checklist only; no backup operation is performed here.

## Before persistence / production
1. Establish an isolated development database or approved backup/restore test environment.
2. Design and review migrations without touching production records.
3. Implement server-side settings API, audit log and owner authorization.
4. Add tested backup/restore and private document storage policies.
5. Run build, automated tests and acceptance checks before deployment.
