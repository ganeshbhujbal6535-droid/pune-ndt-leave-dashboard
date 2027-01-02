-- PNS leave encashment foundation: additive and auditable.
-- Encashment is recorded separately; approval/payment and balance deduction
-- are performed only through owner-authorized workflows added in a later step.
ALTER TABLE public.payroll_entries
  ADD COLUMN IF NOT EXISTS leave_encashment_amount numeric NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.leave_encashments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  financial_year text NOT NULL,
  encashment_days numeric NOT NULL CHECK (encashment_days > 0),
  basic_salary numeric NOT NULL CHECK (basic_salary >= 0),
  divisor numeric NOT NULL DEFAULT 26 CHECK (divisor = 26),
  daily_rate numeric GENERATED ALWAYS AS (basic_salary / divisor) STORED,
  encashment_amount numeric GENERATED ALWAYS AS (round((basic_salary / divisor) * encashment_days, 2)) STORED,
  status text NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending','Approved','Rejected','Paid','Cancelled')),
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  payroll_entry_id uuid REFERENCES public.payroll_entries(id) ON DELETE RESTRICT,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS leave_encashments_employee_year_idx
  ON public.leave_encashments(employee_id, financial_year);

CREATE INDEX IF NOT EXISTS leave_encashments_status_idx
  ON public.leave_encashments(status);

ALTER TABLE public.leave_encashments ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.leave_encashments IS
  'Owner-managed leave encashment audit ledger. Amount = Basic Salary / 26 * encashment days. Approval and balance deduction require an atomic owner workflow.';
