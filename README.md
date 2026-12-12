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
