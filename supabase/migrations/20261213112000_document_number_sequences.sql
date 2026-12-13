create or replace function public.erp_next_document_number(
  p_document_type text,
  p_year integer
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_number bigint;
  v_fy text;
begin
  if p_document_type not in ('RT_JOB', 'RT_REPORT', 'QUOTATION', 'PROFORMA_INVOICE', 'TAX_INVOICE', 'CREDIT_NOTE') then
    raise exception 'Unsupported document type.';
  end if;
  if p_year < 2000 or p_year > 2100 then
    raise exception 'Invalid financial year.';
  end if;

  v_fy := p_year::text || '-' || right((p_year + 1)::text, 2);
  v_prefix := case p_document_type
    when 'RT_JOB' then 'PNS-RT-' || p_year::text || '-'
    when 'RT_REPORT' then 'PNS/RT/' || v_fy || '/'
    when 'QUOTATION' then 'PNS/QTN/' || v_fy || '/'
    when 'PROFORMA_INVOICE' then 'PNS/PI/' || v_fy || '/'
    when 'TAX_INVOICE' then 'PNS/INV/' || v_fy || '/'
    when 'CREDIT_NOTE' then 'PNS/CN/' || v_fy || '/'
  end;

  insert into public.document_sequences (document_type, financial_year, prefix, next_number)
  values (p_document_type, v_fy, v_prefix, 2)
  on conflict (document_type, financial_year)
  do update set
    next_number = public.document_sequences.next_number + 1,
    updated_at = now()
  returning next_number - 1 into v_number;

  return v_prefix || lpad(v_number::text, 3, '0');
end;
$$;

revoke all on function public.erp_next_document_number(text, integer) from public, anon, authenticated;
grant execute on function public.erp_next_document_number(text, integer) to service_role;
