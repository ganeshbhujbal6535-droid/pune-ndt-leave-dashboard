# ERP Owner Edge Function — deployment notes

Function name: `erp-owner`

## Environment variables (server-side only)
- `SUPABASE_URL` — supplied by Supabase runtime.
- `PNS_ANON_KEY` — existing publishable/legacy anon key used only to verify the user's session with Auth.
- `PNS_SERVICE_ROLE_KEY` — service-role secret; server-side only, never put in browser or Git.
- `PNS_OWNER_USER_ID` — exact Supabase Auth UUID for the sole Owner.
- `PNS_ALLOWED_ORIGIN` — optional exact frontend origin for CORS.

## Supported actions
- `health` — confirms authenticated Owner identity.
- `employee_list` — read-only employee master.
- `pending_leave_list` — read-only pending leave requests.
- `leave_balance_preview` — read-only calculation; never writes to `leave_balance`.

All write actions intentionally return an error until audit logging, validation, and tests are completed. Keep `verify_jwt=true` when deploying.

## Deployment safety
1. Confirm a verified backup and owner UUID.
2. Set environment variables in Supabase Edge Function Secrets.
3. Deploy as a new function named `erp-owner`; do not replace `leave-admin` or `whatsapp-leave-webhook`.
4. Test with Owner JWT and a non-owner JWT. Non-owner must receive 403.
5. Confirm the balance preview does not change any row in `leave_balance`.

This function is a read-only integration foundation, not a complete production ERP backend.
