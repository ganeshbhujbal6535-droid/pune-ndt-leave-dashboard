# ERP V2 Owner Authentication Setup

The isolated ERP database and `erp-admin` Edge Function are provisioned in the Development Supabase project.

## Current state
- Project ref: `bnrrjjjfbapmnafzkqgc`
- Project URL: `https://bnrrjjjfbapmnafzkqgc.supabase.co`
- Edge Function: `erp-admin`, ACTIVE, version 1, `verify_jwt=true`\n- GitHub Actions build: successful on commit `d51c172cd74dcba21243f3a75c5e11da30c98f3c`.\n- Vercel Preview deployment is currently blocked by the account's daily deployment API quota (HTTP 402; retry after 24 hours).
- The function fails closed until `ERP_OWNER_USER_ID` is configured.
- The new project's Auth user list was verified empty at setup time.\n- React employee, attendance, incentive and payroll employee lookups now call `erp-admin`.\n- Vercel Preview environment variables for branch `erp-v2-foundation` now point to this isolated project; Production environment variables were not changed.
- Production Leave System is separate and unchanged.

## One-time owner setup in Supabase Dashboard
1. Open Authentication > Users in the Development project.
2. Create exactly one owner user using the owner's intended sign-in email and a strong password. Do not enable public sign-ups.
3. Copy that user's UUID from the Users table.
4. Open Edge Functions > Secrets and add `ERP_OWNER_USER_ID` with that UUID.
5. Confirm the built-in `SUPABASE_URL` and server-side service-role/secret key environment are available. Never put a service-role/secret key in Vercel or browser code.
6. Test the function with the owner session. A non-owner must receive HTTP 403.

## Frontend preview configuration
The Vercel preview app must use only these public values:
- `VITE_SUPABASE_URL=https://bnrrjjjfbapmnafzkqgc.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_8p7NJ_co9nr2fGmeT15Bkg_JlwqhCqe`

Apply these only to the `erp-v2-foundation` Preview environment. Do not alter Production environment variables or the production project.

## API contract currently implemented
POST `/functions/v1/erp-admin` with the user's Supabase access token and a JSON action:
- `health`
- `company_get`
- `employee_list`
- `employee_create`
- `employee_update`
- `employee_status`
- `shifts_list`
- `attendance_list`
- `attendance_save`
- `attendance_approve`

All actions require a valid Supabase Auth user whose ID exactly matches `ERP_OWNER_USER_ID`. The function uses server-side elevated access only after this check. Public table policies remain absent and RLS remains enabled.

## Important
- Do not copy production employee/leave records until the owner explicitly approves the data mapping and migration.
- Do not disable RLS or expose privileged keys to the browser.
- The React employee/attendance/incentive/payroll employee lookups have been switched to `erp-admin`; the UI still needs end-to-end testing after the owner Auth user and secret are configured.\n- Preview environment variables have been updated on `pune-ndt-erp-preview` for the `erp-v2-foundation` branch only. No Production Vercel variables were changed.
- Verify the build and preview deployment before calling the ERP usable.
