# Pune NDT Services ERP V2

Development branch: `erp-v2-foundation`

## Foundation included
- React + Vite application shell
- Supabase Auth sign-in
- Responsive module navigation and dashboard
- Environment-based Supabase configuration
- No production database changes

## Run locally
1. Install Node.js LTS.
2. Copy `.env.example` to `.env.local`.
3. Add the existing Supabase project URL and publishable key.
4. Run `npm install`, then `npm run dev`.

## Security and deployment
- This branch is a development preview, not the production app.
- Service-role keys, Meta app secrets, WhatsApp access tokens and owner passwords must remain server-side.
- Enforce owner permissions in Edge Functions and database policies.
- Review additive schema migrations and verify backups before production changes.
- Navigation placeholders are not completed business workflows.

## Roadmap
HR, Attendance, Leave, Incentives, Payroll, Accounts, Customers/Sites, RT Jobs, RT Reports/QC, Inventory/Equipment, Settings/Access.
