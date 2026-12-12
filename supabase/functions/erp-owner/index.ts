import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("PNS_ALLOWED_ORIGIN") ?? "https://pune-ndt-leave-dashboard.vercel.app",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const validYear = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 2000 && n <= 2100;
const normalizePhone = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const clean = (v: unknown, max=200) => String(v ?? "").trim().slice(0,max);
function workingDays(from: string, to: string, weeklyOff: string, year: number) {
  const start = new Date(Math.max(Date.parse(from+"T00:00:00Z"), Date.UTC(year,0,1)));
  const end = new Date(Math.min(Date.parse(to+"T00:00:00Z"), Date.UTC(year,11,31)));
  let count=0;
  for(let t=start.getTime();t<=end.getTime();t+=86400000) if(new Date(t).getUTCDay() !== days.indexOf(weeklyOff)) count++;
  return count;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({success:false,error:"Method not allowed"},405);
  try {
    const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("PNS_ANON_KEY"), service=Deno.env.get("PNS_SERVICE_ROLE_KEY"), ownerId=Deno.env.get("PNS_OWNER_USER_ID");
    if(!url || !anon || !service || !ownerId) return json({success:false,error:"Owner backend environment is incomplete"},500);
    const authHeader=req.headers.get("Authorization") ?? "";
    if(!authHeader.startsWith("Bearer ")) return json({success:false,error:"Login required"},401);
    const token=authHeader.slice(7);
    const authClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:authData,error:authError}=await authClient.auth.getUser(token);
    if(authError || !authData.user || authData.user.id!==ownerId) return json({success:false,error:"Owner access denied"},403);
    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const body=await req.json().catch(()=>null);
    if(!body || typeof body.action!=="string") return json({success:false,error:"Invalid request"},400);
    const actor=authData.user.id;

    if(body.action==="health") return json({success:true,service:"erp-owner",owner_verified:true,mode:"owner-verified"});
    if(body.action==="employee_list") {
      const {data,error}=await admin.from("employees").select("id,employee_id,employee_name,mobile_number,designation,joining_date,weekly_off,cl_entitlement,sl_entitlement,el_entitlement,employment_status,salary,shift_code,bank_name,bank_account_name,bank_account_number,bank_ifsc,document_metadata").order("employee_id");
      if(error) return json({success:false,error:"Unable to load employees"},500);
      return json({success:true,employees:data??[]});
    }
    if(body.action==="employee_create") {
      const name=clean(body.employee_name,120), phone=normalizePhone(body.mobile_number), designation=clean(body.designation,80);
      if(!name || phone.length<10 || phone.length>15) return json({success:false,error:"Employee name and valid mobile number are required"},400);
      const weekly=clean(body.weekly_off,12)||"Sunday";
      if(!days.includes(weekly)) return json({success:false,error:"Invalid weekly off"},400);
      const salary=body.salary==null || body.salary==="" ? null : Number(body.salary);
      if(salary!==null && (!Number.isFinite(salary)||salary<0||salary>100000000)) return json({success:false,error:"Invalid salary"},400);
      const {data:employeeCode,error:codeError}=await admin.rpc("next_pns_employee_code");
      if(codeError || !employeeCode) return json({success:false,error:"Employee ID generator is not installed. Apply the Employee Master migration first."},503);
      const row={employee_id:employeeCode,employee_name:name,mobile_number:clean(body.mobile_number,20),designation:designation||null,joining_date:body.joining_date||null,weekly_off:weekly,cl_entitlement:Number.isInteger(body.cl_entitlement)?body.cl_entitlement:12,sl_entitlement:Number.isInteger(body.sl_entitlement)?body.sl_entitlement:6,el_entitlement:Number.isInteger(body.el_entitlement)?body.el_entitlement:13,employment_status:"Active",salary,shift_code:clean(body.shift_code,20)||null,bank_name:clean(body.bank_name,100)||null,bank_account_name:clean(body.bank_account_name,120)||null,bank_account_number:clean(body.bank_account_number,34)||null,bank_ifsc:clean(body.bank_ifsc,11).toUpperCase()||null,document_metadata:Array.isArray(body.document_metadata)?body.document_metadata.slice(0,30):[]};
      if([row.cl_entitlement,row.sl_entitlement,row.el_entitlement].some(n=>!Number.isInteger(n)||n<0||n>365)) return json({success:false,error:"Leave entitlements must be whole numbers from 0 to 365"},400);
      const {data,error}=await admin.from("employees").insert(row).select("id,employee_id,employee_name,mobile_number,designation,joining_date,weekly_off,employment_status,salary,shift_code").single();
      if(error) return json({success:false,error:error.code==="23505"?"Mobile number or employee ID already exists":"Unable to create employee"},error.code==="23505"?409:500);
      await admin.from("employee_audit_log").insert({employee_id:employeeCode,action:"created",new_values:row,changed_by:actor});
      return json({success:true,employee:data},201);
    }
    if(body.action==="employee_update") {
      const id=clean(body.employee_id,30);
      if(!id) return json({success:false,error:"Employee ID required"},400);
      const allowed=["employee_name","mobile_number","designation","joining_date","weekly_off","cl_entitlement","sl_entitlement","el_entitlement","salary","shift_code","bank_name","bank_account_name","bank_account_number","bank_ifsc","document_metadata"];
      const patch:Record<string,unknown>={};
      for(const k of allowed) if(Object.prototype.hasOwnProperty.call(body,k)) patch[k]=body[k];
      if(Object.keys(patch).length===0) return json({success:false,error:"No fields to update"},400);
      if("employee_name" in patch) patch.employee_name=clean(patch.employee_name,120);
      if("mobile_number" in patch) { const p=normalizePhone(patch.mobile_number); if(p.length<10||p.length>15)return json({success:false,error:"Invalid mobile number"},400); }
      if("weekly_off" in patch && !days.includes(String(patch.weekly_off))) return json({success:false,error:"Invalid weekly off"},400);
      for(const k of ["cl_entitlement","sl_entitlement","el_entitlement"]) if(k in patch && (!Number.isInteger(patch[k]) || Number(patch[k])<0 || Number(patch[k])>365)) return json({success:false,error:"Invalid leave entitlement"},400);
      if("salary" in patch && patch.salary!==null && patch.salary!=="" && (!Number.isFinite(Number(patch.salary))||Number(patch.salary)<0)) return json({success:false,error:"Invalid salary"},400);
      if("document_metadata" in patch && !Array.isArray(patch.document_metadata)) return json({success:false,error:"Document metadata must be an array"},400);
      if("bank_ifsc" in patch) patch.bank_ifsc=clean(patch.bank_ifsc,11).toUpperCase();
      const {data:old,error:readError}=await admin.from("employees").select("*").eq("employee_id",id).maybeSingle();
      if(readError||!old) return json({success:false,error:"Employee not found"},404);
      const {data,error}=await admin.from("employees").update(patch).eq("employee_id",id).select("id,employee_id,employee_name,mobile_number,designation,joining_date,weekly_off,employment_status,salary,shift_code").single();
      if(error) return json({success:false,error:error.code==="23505"?"Mobile number already exists":"Unable to update employee"},error.code==="23505"?409:500);
      await admin.from("employee_audit_log").insert({employee_id:id,action:"updated",old_values:old,new_values:patch,changed_by:actor});
      return json({success:true,employee:data});
    }
    if(body.action==="employee_status") {
      const id=clean(body.employee_id,30), status=clean(body.employment_status,12);
      if(!id || !["Active","Inactive"].includes(status)) return json({success:false,error:"Employee ID and Active/Inactive status required"},400);
      const {data:old,error:readError}=await admin.from("employees").select("employee_id,employment_status").eq("employee_id",id).maybeSingle();
      if(readError||!old) return json({success:false,error:"Employee not found"},404);
      const {data,error}=await admin.from("employees").update({employment_status:status}).eq("employee_id",id).select("employee_id,employee_name,employment_status").single();
      if(error) return json({success:false,error:"Unable to change employee status"},500);
      await admin.from("employee_audit_log").insert({employee_id:id,action:"status_changed",old_values:old,new_values:{employment_status:status},changed_by:actor});
      return json({success:true,employee:data});
    }
    if(body.action==="payroll_run_list") {
      const {data,error}=await admin.from("payroll_runs").select("id,payroll_year,payroll_month,period_start,period_end,status,created_at,approved_at,locked_at").order("payroll_year",{ascending:false}).order("payroll_month",{ascending:false});
      if(error) return json({success:false,error:"Unable to load payroll runs"},500);
      return json({success:true,runs:data??[]});
    }
    if(body.action==="payroll_export_data") {
      const runId=clean(body.payroll_run_id,50);
      if(!runId) return json({success:false,error:"Payroll run ID required"},400);
      const {data:run,error:runError}=await admin.from("payroll_runs").select("*").eq("id",runId).maybeSingle();
      if(runError||!run) return json({success:false,error:"Payroll run not found"},404);
      const {data:items,error:itemError}=await admin.from("payroll_items").select("*").eq("payroll_run_id",runId).order("employee_id");
      if(itemError) return json({success:false,error:"Unable to load payroll export"},500);
      const ids=(items??[]).map(x=>x.employee_id);
      const {data:employees,error:employeeError}=ids.length?await admin.from("employees").select("employee_id,bank_name,bank_account_name,bank_account_number,bank_ifsc,mobile_number").in("employee_id",ids):{data:[],error:null};
      if(employeeError) return json({success:false,error:"Unable to load employee bank details"},500);
      const bankById=new Map((employees??[]).map(e=>[e.employee_id,e]));
      return json({success:true,run,items:(items??[]).map(item=>({...item,bank:bankById.get(item.employee_id)??null}))});
    }
    if(body.action==="payroll_items_list") {
      const runId=clean(body.payroll_run_id,50);
      if(!runId) return json({success:false,error:"Payroll run ID required"},400);
      const {data,error}=await admin.from("payroll_items").select("id,payroll_run_id,employee_id,employee_name_snapshot,designation_snapshot,salary_snapshot,allowances,incentive,extra_payment,reimbursement,advance_recovery,other_deduction,pt_deduction,gross_pay,total_deductions,net_pay,remarks").eq("payroll_run_id",runId).order("employee_id");
      if(error) return json({success:false,error:"Unable to load payroll items"},500);
      return json({success:true,items:data??[]});
    }
    if(body.action==="payroll_draft_create") {
      const year=Number(body.payroll_year), month=Number(body.payroll_month);
      if(!Number.isInteger(year)||year<2000||year>2100||!Number.isInteger(month)||month<1||month>12) return json({success:false,error:"Valid payroll year and month are required"},400);
      const {data:employees,error:empError}=await admin.from("employees").select("employee_id,employee_name,designation,salary").eq("employment_status","Active").order("employee_id");
      if(empError) return json({success:false,error:"Unable to load active employees. Apply Employee Master migration first."},500);
      const missing=(employees??[]).filter(e=>e.salary===null || e.salary===undefined).map(e=>({employee_id:e.employee_id,employee_name:e.employee_name}));
      if(missing.length) return json({success:false,error:"Set monthly salary for all active employees before creating payroll.",employees_missing_salary:missing},409);
      const periodStart=`${year}-${String(month).padStart(2,"0")}-01`;
      const lastDay=new Date(Date.UTC(year,month,0)).getUTCDate();
      const periodEnd=`${year}-${String(month).padStart(2,"0")}-${lastDay}`;
      const {data:run,error:runError}=await admin.from("payroll_runs").insert({payroll_year:year,payroll_month:month,period_start:periodStart,period_end:periodEnd,status:"draft",created_by:actor}).select("*").single();
      if(runError) return json({success:false,error:runError.code==="23505"?"Payroll draft already exists for this month":"Unable to create payroll draft"},runError.code==="23505"?409:500);
      const items=(employees??[]).map(e=>{const salary=Number(e.salary);return {payroll_run_id:run.id,employee_id:e.employee_id,employee_name_snapshot:e.employee_name,designation_snapshot:e.designation,salary_snapshot:salary,gross_pay:salary,total_deductions:0,net_pay:salary};});
      const {error:itemError}=await admin.from("payroll_items").insert(items);
      if(itemError) { await admin.from("payroll_runs").delete().eq("id",run.id); return json({success:false,error:"Unable to create payroll employee rows"},500); }
      await admin.from("payroll_audit_log").insert({payroll_run_id:run.id,action:"draft_created",new_values:{payroll_year:year,payroll_month:month,employee_count:items.length},changed_by:actor});
      return json({success:true,run,employee_count:items.length},201);
    }
    if(body.action==="payroll_item_update") {
      const itemId=clean(body.payroll_item_id,50);
      if(!itemId) return json({success:false,error:"Payroll item ID required"},400);
      const allowed=["allowances","incentive","extra_payment","reimbursement","advance_recovery","other_deduction","pt_deduction","remarks"];
      const patch:Record<string,unknown>={};
      for(const k of allowed) if(Object.prototype.hasOwnProperty.call(body,k)) patch[k]=body[k];
      if(!Object.keys(patch).length) return json({success:false,error:"No payroll fields supplied"},400);
      for(const k of allowed.filter(k=>k!=="remarks")) if(k in patch && (!Number.isFinite(Number(patch[k]))||Number(patch[k])<0||Number(patch[k])>100000000)) return json({success:false,error:"Payroll amounts must be non-negative valid numbers"},400);
      if("remarks" in patch) patch.remarks=clean(patch.remarks,500)||null;
      const {data:old,error:readError}=await admin.from("payroll_items").select("*").eq("id",itemId).maybeSingle();
      if(readError||!old) return json({success:false,error:"Payroll item not found"},404);
      const {data:run,error:runError}=await admin.from("payroll_runs").select("status").eq("id",old.payroll_run_id).single();
      if(runError||run.status!=="draft") return json({success:false,error:"Only draft payroll can be edited"},409);
      const v={...old,...patch};
      const gross=Number(v.salary_snapshot)+Number(v.allowances)+Number(v.incentive)+Number(v.extra_payment)+Number(v.reimbursement);
      const deductions=Number(v.advance_recovery)+Number(v.other_deduction)+Number(v.pt_deduction);
      if(deductions>gross) return json({success:false,error:"Total deductions cannot exceed gross pay"},400);
      patch.gross_pay=gross; patch.total_deductions=deductions; patch.net_pay=gross-deductions; patch.updated_at=new Date().toISOString();
      const {data,error}=await admin.from("payroll_items").update(patch).eq("id",itemId).select("*").single();
      if(error) return json({success:false,error:"Unable to update payroll item"},500);
      await admin.from("payroll_audit_log").insert({payroll_run_id:old.payroll_run_id,payroll_item_id:itemId,action:"item_updated",old_values:old,new_values:patch,changed_by:actor});
      return json({success:true,item:data});
    }
    if(body.action==="payroll_run_approve" || body.action==="payroll_run_lock") {
      const runId=clean(body.payroll_run_id,50);
      if(!runId) return json({success:false,error:"Payroll run ID required"},400);
      const {data:run,error:runError}=await admin.from("payroll_runs").select("*").eq("id",runId).maybeSingle();
      if(runError||!run) return json({success:false,error:"Payroll run not found"},404);
      if(body.action==="payroll_run_approve") {
        if(run.status!=="draft") return json({success:false,error:"Only draft payroll can be approved"},409);
        const {data:items,error}=await admin.from("payroll_items").select("id,net_pay").eq("payroll_run_id",runId);
        if(error||!items?.length) return json({success:false,error:"Payroll has no employee rows"},409);
        const {data:updated,error:updateError}=await admin.from("payroll_runs").update({status:"approved",approved_by:actor,approved_at:new Date().toISOString()}).eq("id",runId).eq("status","draft").select("*").single();
        if(updateError) return json({success:false,error:"Payroll approval failed"},409);
        await admin.from("payroll_audit_log").insert({payroll_run_id:runId,action:"run_approved",old_values:{status:"draft"},new_values:{status:"approved",employee_count:items.length},changed_by:actor});
        return json({success:true,run:updated});
      }
      if(run.status!=="approved") return json({success:false,error:"Only approved payroll can be locked"},409);
      const {data:locked,error:lockError}=await admin.from("payroll_runs").update({status:"locked",locked_at:new Date().toISOString()}).eq("id",runId).eq("status","approved").select("*").single();
      if(lockError) return json({success:false,error:"Payroll lock failed"},409);
      await admin.from("payroll_audit_log").insert({payroll_run_id:runId,action:"run_locked",old_values:{status:"approved"},new_values:{status:"locked"},changed_by:actor});
      return json({success:true,run:locked});
    }
    if(body.action==="rt_job_list") {
      const {data:jobs,error}=await admin.from("rt_jobs").select("*").order("created_at",{ascending:false}).limit(500);
      if(error) return json({success:false,error:"Unable to load RT jobs. Apply migration 005 first."},500);
      const ids=(jobs??[]).map(j=>j.id);
      const {data:films, error:filmError}=ids.length?await admin.from("rt_film_entries").select("rt_job_id,film_qty,reshoot_qty").in("rt_job_id",ids):{data:[],error:null};
      if(filmError) return json({success:false,error:"Unable to load film summary"},500);
      const summary=new Map<string,{films:number,reshoots:number}>();
      for(const f of films??[]){const v=summary.get(f.rt_job_id)??{films:0,reshoots:0};v.films+=Number(f.film_qty);v.reshoots+=Number(f.reshoot_qty);summary.set(f.rt_job_id,v);}
      return json({success:true,jobs:(jobs??[]).map(j=>({...j,film_summary:summary.get(j.id)??{films:0,reshoots:0}}))});
    }
    if(body.action==="rt_job_create") {
      const customer=clean(body.customer_name,160),site=clean(body.site_name,160);
      if(!customer||!site) return json({success:false,error:"Customer name and site name are required"},400);
      const count=body.operator_count===undefined?1:Number(body.operator_count);
      if(!Number.isInteger(count)||count<1||count>20) return json({success:false,error:"Operator count must be 1 to 20"},400);
      const priority=clean(body.priority,12)||"Normal",status="Open";
      if(!["Low","Normal","High","Urgent"].includes(priority)) return json({success:false,error:"Invalid job priority"},400);
      const shift=clean(body.shift_code,20)||null;
      if(shift&&!["Day","Night","Rotational"].includes(shift)) return json({success:false,error:"Invalid shift"},400);
      const {data:jobNo,error:noError}=await admin.rpc("next_pns_rt_job_no");
      if(noError||!jobNo) return json({success:false,error:"RT job number generator unavailable. Apply migration 005."},503);
      const row={job_no:jobNo,customer_name:customer,customer_contact:clean(body.customer_contact,40)||null,po_number:clean(body.po_number,80)||null,po_date:body.po_date||null,site_name:site,site_address:clean(body.site_address,300)||null,drawing_number:clean(body.drawing_number,100)||null,code_standard:clean(body.code_standard,120)||null,job_description:clean(body.job_description,1000)||null,priority,status,planned_date:body.planned_date||null,assigned_team:clean(body.assigned_team,250)||null,operator_count:count,supervisor:clean(body.supervisor,120)||null,shift_code:shift,vehicle_number:clean(body.vehicle_number,30)||null,remarks:clean(body.remarks,1000)||null,created_by:actor};
      const {data,error}=await admin.from("rt_jobs").insert(row).select("*").single();
      if(error) return json({success:false,error:"Unable to create RT job. Check required fields and migration 005."},500);
      const {error:auditError}=await admin.from("rt_job_audit_log").insert({rt_job_id:data.id,action:"job_created",new_values:row,changed_by:actor});
      if(auditError) return json({success:false,error:"Job created, but audit log failed. Contact administrator."},500);
      return json({success:true,job:data},201);
    }
    if(body.action==="rt_job_update") {
      const id=clean(body.rt_job_id,50);
      if(!id) return json({success:false,error:"RT job ID required"},400);
      const allowed=["customer_name","customer_contact","po_number","po_date","site_name","site_address","drawing_number","code_standard","job_description","priority","status","planned_date","assigned_team","operator_count","supervisor","shift_code","vehicle_number","remarks"];
      const patch:Record<string,unknown>={};
      for(const k of allowed) if(Object.prototype.hasOwnProperty.call(body,k)) patch[k]=body[k];
      if(!Object.keys(patch).length) return json({success:false,error:"No job fields supplied"},400);
      if("priority" in patch&&!["Low","Normal","High","Urgent"].includes(String(patch.priority))) return json({success:false,error:"Invalid priority"},400);
      if("status" in patch&&!["Open","Scheduled","In Progress","On Hold","Completed","Cancelled"].includes(String(patch.status))) return json({success:false,error:"Invalid job status"},400);
      if("operator_count" in patch&&(!Number.isInteger(patch.operator_count)||Number(patch.operator_count)<1||Number(patch.operator_count)>20)) return json({success:false,error:"Operator count must be 1 to 20"},400);
      if("shift_code" in patch&&patch.shift_code&&!["Day","Night","Rotational"].includes(String(patch.shift_code))) return json({success:false,error:"Invalid shift"},400);
      const {data:old,error:readError}=await admin.from("rt_jobs").select("*").eq("id",id).maybeSingle();
      if(readError||!old) return json({success:false,error:"RT job not found"},404);
      patch.updated_at=new Date().toISOString();
      const {data,error}=await admin.from("rt_jobs").update(patch).eq("id",id).select("*").single();
      if(error) return json({success:false,error:"Unable to update RT job"},500);
      const {error:auditError}=await admin.from("rt_job_audit_log").insert({rt_job_id:id,action:"job_updated",old_values:old,new_values:patch,changed_by:actor});
      if(auditError) return json({success:false,error:"Job updated, but audit log failed. Contact administrator."},500);
      return json({success:true,job:data});
    }
    if(body.action==="rt_film_entry_create") {
      const jobId=clean(body.rt_job_id,50),qty=Number(body.film_qty),reshoot=Number(body.reshoot_qty??0);
      if(!jobId||!body.exposure_date||!Number.isInteger(qty)||qty<0||!Number.isInteger(reshoot)||reshoot<0||reshoot>qty) return json({success:false,error:"Job, exposure date and valid film / reshoot quantities are required"},400);
      const {data:job,error:jobError}=await admin.from("rt_jobs").select("id,job_no,status").eq("id",jobId).maybeSingle();
      if(jobError||!job) return json({success:false,error:"RT job not found"},404);
      const row={rt_job_id:jobId,exposure_date:body.exposure_date,film_type:clean(body.film_type,60)||null,film_size:clean(body.film_size,40)||null,film_qty:qty,exposure_type:clean(body.exposure_type,40)||null,report_number:clean(body.report_number,80)||null,reshoot_qty:reshoot,reshoot_reason:clean(body.reshoot_reason,500)||null,remarks:clean(body.remarks,500)||null,entered_by:actor};
      const {data,error}=await admin.from("rt_film_entries").insert(row).select("*").single();
      if(error) return json({success:false,error:"Unable to save film entry"},500);
      const {error:auditError}=await admin.from("rt_job_audit_log").insert({rt_job_id:jobId,film_entry_id:data.id,action:"film_entry_created",new_values:row,changed_by:actor});
      if(auditError) return json({success:false,error:"Film entry saved, but audit log failed. Contact administrator."},500);
      return json({success:true,entry:data,job_no:job.job_no},201);
    }
    if(body.action==="rt_film_entry_list") {
      const jobId=clean(body.rt_job_id,50);
      if(!jobId) return json({success:false,error:"RT job ID required"},400);
      const {data,error}=await admin.from("rt_film_entries").select("*").eq("rt_job_id",jobId).order("exposure_date",{ascending:false}).order("created_at",{ascending:false});
      if(error) return json({success:false,error:"Unable to load film entries"},500);
      return json({success:true,entries:data??[]});
    }
    if(body.action==="party_list") {
      const {data,error}=await admin.from("erp_parties").select("*").order("party_name").limit(1000);
      if(error) return json({success:false,error:"Unable to load parties. Apply migration 006."},500);
      return json({success:true,parties:data??[]});
    }
    if(body.action==="party_create") {
      const name=clean(body.party_name,180),type=clean(body.party_type,20)||"Customer";
      if(!name||!["Customer","Vendor","Both"].includes(type))return json({success:false,error:"Valid party name and type are required"},400);
      const row={party_name:name,party_type:type,contact_person:clean(body.contact_person,120)||null,mobile:clean(body.mobile,30)||null,email:clean(body.email,160)||null,billing_address:clean(body.billing_address,1000)||null,site_address:clean(body.site_address,1000)||null,gstin:clean(body.gstin,15).toUpperCase()||null,state_code:clean(body.state_code,2)||null,pan:clean(body.pan,10).toUpperCase()||null,credit_days:Math.max(0,Math.min(365,Number(body.credit_days)||0)),opening_balance:Number(body.opening_balance)||0,remarks:clean(body.remarks,1000)||null,created_by:actor};
      const {data,error}=await admin.from("erp_parties").insert(row).select("*").single();
      if(error)return json({success:false,error:"Unable to create customer/vendor"},500);
      const {error:a}=await admin.from("erp_accounts_audit_log").insert({entity_type:"party",entity_id:data.id,action:"created",new_values:row,changed_by:actor});
      if(a)return json({success:false,error:"Party created, audit log failed"},500);
      return json({success:true,party:data},201);
    }
    if(body.action==="rt_job_options") {
      const {data,error}=await admin.from("rt_jobs").select("id,job_no,customer_name,site_name").order("created_at",{ascending:false}).limit(500);
      if(error)return json({success:false,error:"Unable to load RT job options"},500);
      return json({success:true,jobs:data??[]});
    }
    if(body.action==="quotation_list") {
      const {data,error}=await admin.from("erp_quotations").select("*,erp_parties(party_name)").order("created_at",{ascending:false}).limit(500);
      if(error)return json({success:false,error:"Unable to load quotations"},500);
      return json({success:true,quotations:data??[]});
    }
    if(body.action==="quotation_create") {
      const partyId=clean(body.party_id,50),lines=Array.isArray(body.items)?body.items:[];
      if(!partyId||!lines.length||lines.length>100)return json({success:false,error:"Select a customer and add at least one item"},400);
      const {data:party,error:partyError}=await admin.from("erp_parties").select("id,party_type,is_active").eq("id",partyId).maybeSingle();
      if(partyError||!party||!party.is_active||!["Customer","Both"].includes(party.party_type))return json({success:false,error:"Active customer not found"},404);
      const treatment=clean(body.gst_treatment,20)||"IGST";
      if(!["IGST","CGST_SGST","EXEMPT","UNREGISTERED"].includes(treatment))return json({success:false,error:"Invalid GST treatment"},400);
      const items=[];let subtotal=0,cgst=0,sgst=0,igst=0;
      for(const x of lines){
        const desc=clean(x.description,250),qty=Number(x.quantity),rate=Number(x.rate),gst=Number(x.gst_rate??18);
        if(!desc||!Number.isFinite(qty)||qty<=0||!Number.isFinite(rate)||rate<0||!Number.isFinite(gst)||gst<0||gst>100)return json({success:false,error:"Invalid quotation line item"},400);
        const taxable=Math.round(qty*rate*100)/100, tax=treatment==="EXEMPT"||treatment==="UNREGISTERED"?0:Math.round(taxable*gst)/100;
        subtotal+=taxable;
        if(treatment==="CGST_SGST"){cgst+=Math.round(tax/2*100)/100;sgst+=Math.round(tax/2*100)/100;}else if(treatment==="IGST")igst+=tax;
        items.push({description:desc,hsn_sac:clean(x.hsn_sac,20)||null,quantity:qty,unit:clean(x.unit,30)||"Job",rate,gst_rate:gst,taxable_amount:taxable,line_total:taxable+tax});
      }
      const discount=Number(body.discount_amount)||0;if(discount<0||discount>subtotal)return json({success:false,error:"Invalid discount"},400);
      const ratio=subtotal?((subtotal-discount)/subtotal):0;
      subtotal=Math.round((subtotal-discount)*100)/100;cgst=Math.round(cgst*ratio*100)/100;sgst=Math.round(sgst*ratio*100)/100;igst=Math.round(igst*ratio*100)/100;
      const total=Math.round((subtotal+cgst+sgst+igst)*100)/100;
      const {data:no,error:noError}=await admin.rpc("next_pns_document_no",{doc_type:"QUOTE"});
      if(noError||!no)return json({success:false,error:"Quotation number generator unavailable"},503);
      const row={quotation_no:no,party_id:partyId,quotation_date:body.quotation_date||new Date().toISOString().slice(0,10),valid_until:body.valid_until||null,subject:clean(body.subject,200)||null,reference_no:clean(body.reference_no,100)||null,place_of_supply:clean(body.place_of_supply,100)||null,gst_treatment:treatment,subtotal,discount_amount:discount,cgst_amount:cgst,sgst_amount:sgst,igst_amount:igst,grand_total:total,status:"Draft",terms:clean(body.terms,2000)||null,notes:clean(body.notes,1000)||null,created_by:actor};
      const {data:q,error:qError}=await admin.from("erp_quotations").insert(row).select("*").single();
      if(qError)return json({success:false,error:"Unable to create quotation"},500);
      const {error:itemError}=await admin.from("erp_quotation_items").insert(items.map(x=>({...x,quotation_id:q.id})));
      if(itemError){await admin.from("erp_quotations").delete().eq("id",q.id);return json({success:false,error:"Unable to save quotation items"},500);}
      const {error:a}=await admin.from("erp_accounts_audit_log").insert({entity_type:"quotation",entity_id:q.id,action:"created",new_values:{...row,items},changed_by:actor});
      if(a)return json({success:false,error:"Quotation saved, audit log failed"},500);
      return json({success:true,quotation:q,items},201);
    }
    if(body.action==="quotation_items_list") {
      const id=clean(body.quotation_id,50);if(!id)return json({success:false,error:"Quotation ID required"},400);
      const {data,error}=await admin.from("erp_quotation_items").select("*").eq("quotation_id",id).order("id");
      if(error)return json({success:false,error:"Unable to load quotation items"},500);
      return json({success:true,items:data??[]});
    }
    if(body.action==="invoice_list") {
      const {data,error}=await admin.from("erp_invoices").select("*,erp_parties(party_name)").order("invoice_date",{ascending:false}).limit(1000);
      if(error)return json({success:false,error:"Unable to load invoices"},500);
      return json({success:true,invoices:data??[]});
    }
    if(body.action==="invoice_items_list") {
      const id=clean(body.invoice_id,50);if(!id)return json({success:false,error:"Invoice ID required"},400);
      const {data:invoice,error:invoiceError}=await admin.from("erp_invoices").select("id,invoice_no,invoice_date,due_date,place_of_supply,gst_treatment,subtotal,discount_amount,cgst_amount,sgst_amount,igst_amount,tds_amount,round_off,grand_total,amount_received,balance_due,status,terms,notes,erp_parties(*)").eq("id",id).maybeSingle();
      if(invoiceError||!invoice)return json({success:false,error:"Invoice not found"},404);
      const {data:items,error}=await admin.from("erp_invoice_items").select("*").eq("invoice_id",id).order("id");
      if(error)return json({success:false,error:"Unable to load invoice items"},500);
      return json({success:true,invoice,items:items??[]});
    }
    if(body.action==="invoice_create") {
      const partyId=clean(body.party_id,50),lines=Array.isArray(body.items)?body.items:[];
      if(!partyId||!lines.length||lines.length>100)return json({success:false,error:"Select a customer and add invoice items"},400);
      const {data:party,error:partyError}=await admin.from("erp_parties").select("id,party_type,is_active").eq("id",partyId).maybeSingle();
      if(partyError||!party||!party.is_active||!["Customer","Both"].includes(party.party_type))return json({success:false,error:"Active customer not found"},404);
      const treatment=clean(body.gst_treatment,20)||"IGST";
      if(!["IGST","CGST_SGST","EXEMPT","UNREGISTERED"].includes(treatment))return json({success:false,error:"Invalid GST treatment"},400);
      const items=[];let subtotal=0,cgst=0,sgst=0,igst=0;
      for(const x of lines){const desc=clean(x.description,250),qty=Number(x.quantity),rate=Number(x.rate),gst=Number(x.gst_rate??18);if(!desc||!Number.isFinite(qty)||qty<=0||!Number.isFinite(rate)||rate<0||!Number.isFinite(gst)||gst<0||gst>100)return json({success:false,error:"Invalid invoice item"},400);const taxable=Math.round(qty*rate*100)/100,tax=treatment==="EXEMPT"||treatment==="UNREGISTERED"?0:Math.round(taxable*gst)/100;subtotal+=taxable;if(treatment==="CGST_SGST"){cgst+=Math.round(tax/2*100)/100;sgst+=Math.round(tax/2*100)/100;}else if(treatment==="IGST")igst+=tax;items.push({description:desc,hsn_sac:clean(x.hsn_sac,20)||null,quantity:qty,unit:clean(x.unit,30)||"Job",rate,gst_rate:gst,taxable_amount:taxable,line_total:taxable+tax});}
      const discount=Number(body.discount_amount)||0;if(discount<0||discount>subtotal)return json({success:false,error:"Invalid discount"},400);
      const ratio=subtotal?(subtotal-discount)/subtotal:0;subtotal=Math.round((subtotal-discount)*100)/100;cgst=Math.round(cgst*ratio*100)/100;sgst=Math.round(sgst*ratio*100)/100;igst=Math.round(igst*ratio*100)/100;
      const tds=Number(body.tds_amount)||0;if(tds<0)return json({success:false,error:"Invalid TDS amount"},400);
      const total=Math.round((subtotal+cgst+sgst+igst-tds+(Number(body.round_off)||0))*100)/100;if(total<0)return json({success:false,error:"Invoice total cannot be negative"},400);
      const {data:no,error:noError}=await admin.rpc("next_pns_document_no",{doc_type:"INVOICE"});if(noError||!no)return json({success:false,error:"Invoice number generator unavailable"},503);
      const row={invoice_no:no,party_id:partyId,quotation_id:clean(body.quotation_id,50)||null,rt_job_id:clean(body.rt_job_id,50)||null,invoice_date:body.invoice_date||new Date().toISOString().slice(0,10),due_date:body.due_date||null,place_of_supply:clean(body.place_of_supply,100)||null,gst_treatment:treatment,subtotal,discount_amount:discount,cgst_amount:cgst,sgst_amount:sgst,igst_amount:igst,tds_amount:tds,round_off:Number(body.round_off)||0,grand_total:total,amount_received:0,balance_due:total,status:"Draft",terms:clean(body.terms,2000)||null,notes:clean(body.notes,1000)||null,created_by:actor};
      const {data:inv,error:invError}=await admin.from("erp_invoices").insert(row).select("*").single();if(invError)return json({success:false,error:"Unable to create invoice"},500);
      const {error:itemError}=await admin.from("erp_invoice_items").insert(items.map(x=>({...x,invoice_id:inv.id})));if(itemError){await admin.from("erp_invoices").delete().eq("id",inv.id);return json({success:false,error:"Unable to save invoice items"},500);}
      const {error:a}=await admin.from("erp_accounts_audit_log").insert({entity_type:"invoice",entity_id:inv.id,action:"created",new_values:{...row,items},changed_by:actor});if(a)return json({success:false,error:"Invoice created, audit log failed"},500);
      return json({success:true,invoice:inv},201);
    }
    if(body.action==="invoice_issue") {
      const id=clean(body.invoice_id,50);if(!id)return json({success:false,error:"Invoice ID required"},400);
      const {data:old,error:readError}=await admin.from("erp_invoices").select("*").eq("id",id).maybeSingle();if(readError||!old)return json({success:false,error:"Invoice not found"},404);
      if(old.status!=="Draft")return json({success:false,error:"Only draft invoices can be issued"},409);
      const {data:updated,error}=await admin.from("erp_invoices").update({status:"Issued",updated_at:new Date().toISOString()}).eq("id",id).eq("status","Draft").select("*").single();if(error)return json({success:false,error:"Unable to issue invoice"},409);
      await admin.from("erp_accounts_audit_log").insert({entity_type:"invoice",entity_id:id,action:"issued",old_values:{status:"Draft"},new_values:{status:"Issued"},changed_by:actor});
      return json({success:true,invoice:updated});
    }
    if(body.action==="receipt_create") {
      const invoiceId=clean(body.invoice_id,50),amount=Number(body.amount),mode=clean(body.payment_mode,30);
      if(!invoiceId||!Number.isFinite(amount)||amount<=0||!["Cash","Bank Transfer","UPI","Cheque","Other"].includes(mode))return json({success:false,error:"Valid invoice, amount and payment mode are required"},400);
      const {data:inv,error:invError}=await admin.from("erp_invoices").select("*").eq("id",invoiceId).maybeSingle();if(invError||!inv)return json({success:false,error:"Invoice not found"},404);
      if(inv.status==="Draft"||inv.status==="Cancelled")return json({success:false,error:"Receipt cannot be posted against draft/cancelled invoice"},409);
      if(amount>Number(inv.balance_due)+0.01)return json({success:false,error:"Receipt exceeds outstanding invoice balance"},400);
      const {data:no,error:noError}=await admin.rpc("next_pns_document_no",{doc_type:"RECEIPT"});if(noError||!no)return json({success:false,error:"Receipt number generator unavailable"},503);
      const row={receipt_no:no,invoice_id:invoiceId,receipt_date:body.receipt_date||new Date().toISOString().slice(0,10),amount,payment_mode:mode,reference_no:clean(body.reference_no,100)||null,bank_name:clean(body.bank_name,100)||null,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data:receipt,error}=await admin.from("erp_receipts").insert(row).select("*").single();if(error)return json({success:false,error:"Unable to post receipt"},500);
      const received=Math.round((Number(inv.amount_received)+amount)*100)/100,bal=Math.max(0,Math.round((Number(inv.grand_total)-received)*100)/100),status=bal<=0.01?"Paid":"Partially Paid";
      const {error:updateError}=await admin.from("erp_invoices").update({amount_received:received,balance_due:bal,status,updated_at:new Date().toISOString()}).eq("id",invoiceId);
      if(updateError)return json({success:false,error:"Receipt saved but invoice balance update failed; reconcile before further posting"},500);
      const {error:a}=await admin.from("erp_accounts_audit_log").insert({entity_type:"receipt",entity_id:receipt.id,action:"receipt_posted",new_values:row,changed_by:actor});
      if(a)return json({success:false,error:"Receipt posted, audit log failed"},500);
      return json({success:true,receipt,balance_due:bal,status});
    }
    if(body.action==="inventory_item_list") {
      const {data,error}=await admin.from("inventory_items").select("*").order("category").order("item_name");
      if(error)return json({success:false,error:"Unable to load inventory. Apply migration 007."},500);
      return json({success:true,items:data??[]});
    }
    if(body.action==="inventory_item_create") {
      const name=clean(body.item_name,180),category=clean(body.category,30),unit=clean(body.unit,20)||"Nos";
      if(!name||!["Film","Chemical","Consumable","Equipment","Other"].includes(category))return json({success:false,error:"Item name and valid category are required"},400);
      const reorder=Number(body.reorder_level)||0,rate=Number(body.average_rate)||0;
      if(reorder<0||rate<0)return json({success:false,error:"Reorder level and rate cannot be negative"},400);
      const {data:itemCode,error:codeError}=await admin.rpc("next_pns_inventory_item_code");
      if(codeError||!itemCode)return json({success:false,error:"Inventory item code generator unavailable. Apply migration 007."},503);
      const row={item_code:itemCode,item_name:name,category,brand:clean(body.brand,100)||null,specification:clean(body.specification,250)||null,unit,reorder_level:reorder,average_rate:rate,storage_location:clean(body.storage_location,120)||null,batch_tracking:body.batch_tracking!==false,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("inventory_items").insert(row).select("*").single();
      if(error)return json({success:false,error:"Unable to create inventory item; refresh and retry"},500);
      const {error:a}=await admin.from("inventory_audit_log").insert({entity_type:"inventory_item",entity_id:data.id,action:"created",new_values:row,changed_by:actor});
      if(a)return json({success:false,error:"Item created, audit log failed"},500);
      return json({success:true,item:data},201);
    }
    if(body.action==="inventory_move") {
      const itemId=clean(body.item_id,50),type=clean(body.transaction_type,20),qty=Number(body.quantity),rate=Number(body.unit_rate??0);
      if(!itemId||!["Opening","Inward","Issue","Return","Wastage","Adjustment"].includes(type)||!Number.isFinite(qty)||qty<=0||!Number.isFinite(rate)||rate<0)return json({success:false,error:"Valid item, movement type, quantity and rate required"},400);
      const {data,error}=await admin.rpc("pns_inventory_move",{p_item_id:itemId,p_type:type,p_qty:qty,p_rate:rate,p_date:body.transaction_date||new Date().toISOString().slice(0,10),p_batch:clean(body.batch_no,100),p_expiry:body.expiry_date||null,p_reference:clean(body.reference_no,100),p_issued_to:clean(body.issued_to,120),p_rt_job_id:clean(body.rt_job_id,50)||null,p_remarks:clean(body.remarks,500),p_actor:actor});
      if(error)return json({success:false,error:error.message?.includes("Insufficient stock")?"Insufficient stock": "Stock movement failed; check item and migration 007"},400);
      const tx=data?.transaction;
      const {error:a}=await admin.from("inventory_audit_log").insert({entity_type:"stock_transaction",entity_id:tx?.id,action:type.toLowerCase(),new_values:data,changed_by:actor});
      if(a)return json({success:false,error:"Stock updated, audit log failed; contact administrator"},500);
      return json({success:true,transaction:tx,balance:data?.balance});
    }
    if(body.action==="inventory_transaction_list") {
      const itemId=clean(body.item_id,50);
      let query=admin.from("inventory_stock_transactions").select("*,inventory_items(item_code,item_name,unit)").order("transaction_date",{ascending:false}).limit(1000);
      if(itemId)query=query.eq("item_id",itemId);
      const {data,error}=await query;
      if(error)return json({success:false,error:"Unable to load stock transactions"},500);
      return json({success:true,transactions:data??[]});
    }
    if(body.action==="chemical_disposal_list") {
      const {data,error}=await admin.from("chemical_disposal_register").select("*").order("generation_date",{ascending:false}).limit(1000);
      if(error)return json({success:false,error:"Unable to load chemical register"},500);
      return json({success:true,records:data??[]});
    }
    if(body.action==="chemical_disposal_create") {
      const name=clean(body.chemical_name,150),type=clean(body.chemical_type,30),qty=Number(body.quantity);
      if(!name||!["Developer","Fixer","Stop Bath","Other"].includes(type)||!Number.isFinite(qty)||qty<=0)return json({success:false,error:"Chemical name, type and positive quantity are required"},400);
      const row={chemical_name:name,chemical_type:type,batch_no:clean(body.batch_no,100)||null,quantity:qty,unit:clean(body.unit,20)||"Litre",generation_date:body.generation_date||new Date().toISOString().slice(0,10),disposal_date:body.disposal_date||null,disposal_method:clean(body.disposal_method,250)||null,authorized_vendor:clean(body.authorized_vendor,150)||null,manifest_reference:clean(body.manifest_reference,100)||null,handled_by:clean(body.handled_by,100)||null,approved_by:clean(body.approved_by,100)||null,remarks:clean(body.remarks,500)||null,created_by:actor};
      if(row.disposal_date&&row.disposal_date<row.generation_date)return json({success:false,error:"Disposal date cannot be before generation date"},400);
      const {data,error}=await admin.from("chemical_disposal_register").insert(row).select("*").single();
      if(error)return json({success:false,error:"Unable to save chemical record"},500);
      const {error:a}=await admin.from("inventory_audit_log").insert({entity_type:"chemical_disposal",entity_id:data.id,action:"record_created",new_values:row,changed_by:actor});
      if(a)return json({success:false,error:"Chemical record saved, audit log failed"},500);
      return json({success:true,record:data},201);
    }
    if(body.action==="equipment_list") {
      const {data,error}=await admin.from("ndt_equipment").select("*,ndt_equipment_service_log(service_type,service_date,next_due_date,certificate_number)").order("equipment_name");
      if(error)return json({success:false,error:"Unable to load equipment. Apply migration 008."},500);
      return json({success:true,equipment:data??[]});
    }
    if(body.action==="equipment_create") {
      const name=clean(body.equipment_name,160),type=clean(body.equipment_type,30);
      if(!name||!["X-ray","Gamma Camera","Survey Meter","Dosimeter","Film Processor","IQI","Other"].includes(type))return json({success:false,error:"Equipment name and valid type are required"},400);
      const {data:code,error:codeError}=await admin.rpc("next_pns_equipment_code");if(codeError||!code)return json({success:false,error:"Equipment code generator unavailable. Apply migration 008."},503);
      const row={equipment_code:code,equipment_name:name,equipment_type:type,make_model:clean(body.make_model,150)||null,serial_number:clean(body.serial_number,100)||null,source_type:clean(body.source_type,50)||null,source_activity:clean(body.source_activity,50)||null,purchase_date:body.purchase_date||null,commissioning_date:body.commissioning_date||null,calibration_due:body.calibration_due||null,maintenance_due:body.maintenance_due||null,current_location:clean(body.current_location,150)||null,status:clean(body.status,30)||"Active",remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("ndt_equipment").insert(row).select("*").single();if(error)return json({success:false,error:"Unable to save equipment"},500);
      const {error:a}=await admin.from("ndt_quality_safety_audit_log").insert({entity_type:"equipment",entity_id:data.id,action:"created",new_values:row,changed_by:actor});if(a)return json({success:false,error:"Equipment saved, audit log failed"},500);
      return json({success:true,equipment:data},201);
    }
    if(body.action==="equipment_service_create") {
      const id=clean(body.equipment_id,50),type=clean(body.service_type,30);
      if(!id||!["Calibration","Maintenance","Repair","Performance Test","Other"].includes(type)||!body.service_date)return json({success:false,error:"Equipment, service type and service date required"},400);
      const row={equipment_id:id,service_type:type,service_date:body.service_date,next_due_date:body.next_due_date||null,certificate_number:clean(body.certificate_number,100)||null,service_provider:clean(body.service_provider,150)||null,findings:clean(body.findings,1000)||null,cost:Number(body.cost)||0,remarks:clean(body.remarks,500)||null,entered_by:actor};
      const {data,error}=await admin.from("ndt_equipment_service_log").insert(row).select("*").single();if(error)return json({success:false,error:"Unable to save service record"},500);
      const patch=type==="Calibration"?{calibration_due:row.next_due_date}:type==="Maintenance"?{maintenance_due:row.next_due_date}:{};
      if(Object.keys(patch).length)await admin.from("ndt_equipment").update(patch).eq("id",id);
      await admin.from("ndt_quality_safety_audit_log").insert({entity_type:"equipment_service",entity_id:data.id,action:type.toLowerCase(),new_values:row,changed_by:actor});
      return json({success:true,record:data},201);
    }
    if(body.action==="personnel_document_list") {
      const {data,error}=await admin.from("ndt_personnel_documents").select("*,employees(employee_name)").order("expiry_date");
      if(error)return json({success:false,error:"Unable to load personnel certificates"},500);
      return json({success:true,documents:data??[]});
    }
    if(body.action==="personnel_document_create") {
      const employeeId=clean(body.employee_id,30),type=clean(body.document_type,40);
      if(!employeeId||!["ASNT Level II","RSO Certificate","TLD Badge","Medical Fitness","Training","Identity","Other"].includes(type))return json({success:false,error:"Employee and valid document type required"},400);
      const row={employee_id:employeeId,document_type:type,certificate_number:clean(body.certificate_number,100)||null,issuing_authority:clean(body.issuing_authority,150)||null,issue_date:body.issue_date||null,expiry_date:body.expiry_date||null,verification_status:"Pending",remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("ndt_personnel_documents").insert(row).select("*").single();if(error)return json({success:false,error:"Unable to save certificate record"},500);
      await admin.from("ndt_quality_safety_audit_log").insert({entity_type:"personnel_document",entity_id:data.id,action:"record_created",new_values:row,changed_by:actor});
      return json({success:true,document:data},201);
    }
    if(body.action==="safety_event_list") {
      const {data,error}=await admin.from("ndt_safety_events").select("*").order("event_date",{ascending:false}).limit(500);
      if(error)return json({success:false,error:"Unable to load safety events"},500);
      return json({success:true,events:data??[]});
    }
    if(body.action==="safety_event_create") {
      const type=clean(body.event_type,40),desc=clean(body.description,1500);
      if(!desc||!["Radiation Survey","TLD Review","Source Movement","Emergency Drill","Incident","Near Miss","Safety Inspection","Other"].includes(type))return json({success:false,error:"Event type and description are required"},400);
      const row={event_type:type,location:clean(body.location,150)||null,reference_number:clean(body.reference_number,100)||null,description:desc,corrective_action:clean(body.corrective_action,1500)||null,reported_by:clean(body.reported_by,100)||null,reviewed_by:clean(body.reviewed_by,100)||null,status:"Open",created_by:actor};
      const {data,error}=await admin.from("ndt_safety_events").insert(row).select("*").single();if(error)return json({success:false,error:"Unable to save safety event"},500);
      await admin.from("ndt_quality_safety_audit_log").insert({entity_type:"safety_event",entity_id:data.id,action:"created",new_values:row,changed_by:actor});
      return json({success:true,event:data},201);
    }
    if(body.action==="expense_list") {
      const {data,error}=await admin.from("erp_expenses").select("*,erp_parties(party_name),rt_jobs(job_no)").order("expense_date",{ascending:false}).limit(1000);
      if(error)return json({success:false,error:"Unable to load expenses"},500);
      return json({success:true,expenses:data??[]});
    }
    if(body.action==="expense_create") {
      const category=clean(body.category,80),description=clean(body.description,500),amount=Number(body.amount),gst=Number(body.gst_amount)||0;
      if(!category||!description||!Number.isFinite(amount)||amount<0||!Number.isFinite(gst)||gst<0)return json({success:false,error:"Expense category, description and valid amount required"},400);
      const row={expense_date:body.expense_date||new Date().toISOString().slice(0,10),category,description,vendor_party_id:clean(body.vendor_party_id,50)||null,amount,gst_amount:gst,reference_no:clean(body.reference_no,100)||null,rt_job_id:clean(body.rt_job_id,50)||null,payment_mode:["Cash","Bank Transfer","UPI","Cheque","Other"].includes(body.payment_mode)?body.payment_mode:null,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("erp_expenses").insert(row).select("*").single();if(error)return json({success:false,error:"Unable to save expense"},500);
      const {error:a}=await admin.from("erp_accounts_audit_log").insert({entity_type:"expense",entity_id:data.id,action:"created",new_values:row,changed_by:actor});if(a)return json({success:false,error:"Expense saved, audit log failed"},500);
      return json({success:true,expense:data},201);
    }
    if(body.action==="incentive_rates_list") {
      const {data,error}=await admin.from("pns_incentive_rates").select("*").order("effective_from",{ascending:false});
      if(error)return json({success:false,error:"Unable to load incentive rates. Apply migration 009."},500);
      return json({success:true,rates:data??[]});
    }
    if(body.action==="incentive_rate_create") {
      const effective=clean(body.effective_from,10),threshold=Number(body.team_free_films),teamRate=Number(body.team_rate_per_film),singleRate=Number(body.single_rate_per_film);
      if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(effective)||!Number.isInteger(threshold)||threshold<0||!Number.isFinite(teamRate)||teamRate<0||!Number.isFinite(singleRate)||singleRate<0)return json({success:false,error:"Enter a valid effective date and non-negative incentive rates"},400);
      const {data,error}=await admin.from("pns_incentive_rates").insert({effective_from:effective,team_free_films:threshold,team_rate_per_film:teamRate,single_rate_per_film:singleRate,created_by:actor}).select("*").single();
      if(error)return json({success:false,error:"Unable to save rate. Effective date may already exist."},409);
      return json({success:true,rate:data},201);
    }
    if(body.action==="incentive_preview") {
      const date=clean(body.exposure_date,10),mode=clean(body.operation_mode,10),films=Number(body.film_count),ids=Array.isArray(body.employee_ids)?[...new Set(body.employee_ids.map((x:unknown)=>clean(x,30)).filter(Boolean))].sort():[];
      if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)||!Number.isInteger(films)||films<0||!["Team","Single"].includes(mode)||ids.length!==(mode==="Team"?2:1))return json({success:false,error:"Enter date, film count and correct number of employees"},400);
      const {data:rate,error:rateError}=await admin.from("pns_incentive_rates").select("*").lte("effective_from",date).order("effective_from",{ascending:false}).limit(1).maybeSingle();
      if(rateError||!rate)return json({success:false,error:"No incentive rate is configured for this date"},409);
      const {data:employees,error:empError}=await admin.from("employees").select("employee_id,employee_name,employment_status").in("employee_id",ids);
      if(empError||!employees||employees.length!==ids.length||employees.some(x=>x.employment_status!=="Active"))return json({success:false,error:"Select active registered employees only"},400);
      const perEmployee=mode==="Team"?Math.max(0,films-rate.team_free_films)*Number(rate.team_rate_per_film):films*Number(rate.single_rate_per_film);
      return json({success:true,exposure_date:date,operation_mode:mode,film_count:films,rate,employees:employees.map(x=>({employee_id:x.employee_id,employee_name:x.employee_name,amount:Math.round(perEmployee*100)/100})),amount_per_employee:Math.round(perEmployee*100)/100,total_incentive:Math.round(perEmployee*ids.length*100)/100,free_films:mode==="Team"?rate.team_free_films:0});
    }
    if(body.action==="incentive_entry_create") {
      const date=clean(body.exposure_date,10),mode=clean(body.operation_mode,10),films=Number(body.film_count),ids=Array.isArray(body.employee_ids)?[...new Set(body.employee_ids.map((x:unknown)=>clean(x,30)).filter(Boolean))].sort():[],jobId=clean(body.rt_job_id,50)||null;
      if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)||!Number.isInteger(films)||films<0||!["Team","Single"].includes(mode)||ids.length!==(mode==="Team"?2:1))return json({success:false,error:"Invalid incentive entry details"},400);
      const {data:rate,error:rateError}=await admin.from("pns_incentive_rates").select("*").lte("effective_from",date).order("effective_from",{ascending:false}).limit(1).maybeSingle();
      if(rateError||!rate)return json({success:false,error:"No incentive rate configured for exposure date"},409);
      const {data:employees,error:empError}=await admin.from("employees").select("employee_id,employee_name,employment_status").in("employee_id",ids);
      if(empError||!employees||employees.length!==ids.length||employees.some(x=>x.employment_status!=="Active"))return json({success:false,error:"Select active registered employees only"},400);
      if(jobId){const {data:job,error:jobError}=await admin.from("rt_jobs").select("id").eq("id",jobId).maybeSingle();if(jobError||!job)return json({success:false,error:"RT Job not found"},404);}
      const perEmployee=mode==="Team"?Math.max(0,films-rate.team_free_films)*Number(rate.team_rate_per_film):films*Number(rate.single_rate_per_film),total=Math.round(perEmployee*ids.length*100)/100;
      const snapshot={rate_id:rate.id,effective_from:rate.effective_from,team_free_films:rate.team_free_films,team_rate_per_film:rate.team_rate_per_film,single_rate_per_film:rate.single_rate_per_film,employees:employees.map(x=>({employee_id:x.employee_id,employee_name:x.employee_name,amount:Math.round(perEmployee*100)/100}))};
      const row={exposure_date:date,rt_job_id:jobId,operation_mode:mode,film_count:films,employee_ids:ids,free_threshold:mode==="Team"?rate.team_free_films:0,rate_per_film:mode==="Team"?rate.team_rate_per_film:rate.single_rate_per_film,amount_per_employee:Math.round(perEmployee*100)/100,total_incentive:total,calculation_snapshot:snapshot,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("pns_incentive_entries").insert(row).select("*").single();
      if(error)return json({success:false,error:"Duplicate entry or unable to save incentive record"},409);
      const {error:a}=await admin.from("pns_incentive_audit_log").insert({entry_id:data.id,action:"created",new_values:row,changed_by:actor});
      if(a)return json({success:false,error:"Incentive saved but audit log failed"},500);
      return json({success:true,entry:data},201);
    }
    if(body.action==="incentive_entry_list") {
      const from=clean(body.from_date,10),to=clean(body.to_date,10);
      let q=admin.from("pns_incentive_entries").select("*,rt_jobs(job_no,customer_name)").order("exposure_date",{ascending:false}).limit(1000);
      if(/^\\d{4}-\\d{2}-\\d{2}$/.test(from))q=q.gte("exposure_date",from);
      if(/^\\d{4}-\\d{2}-\\d{2}$/.test(to))q=q.lte("exposure_date",to);
      const {data,error}=await q;if(error)return json({success:false,error:"Unable to load incentive register"},500);
      return json({success:true,entries:data??[]});
    }
    if(body.action==="payroll_apply_incentives") {
      const runId=clean(body.payroll_run_id,50);
      if(!runId)return json({success:false,error:"Payroll run ID required"},400);
      const {data,error}=await admin.rpc("pns_apply_incentives_to_payroll",{p_run_id:runId,p_actor:actor});
      if(error)return json({success:false,error:error.message||"Unable to apply incentives. Apply migration 010 first."},409);
      return json({success:true,result:data});
    }
    if(body.action==="vehicle_list") {
      const {data:vehicles,error}=await admin.from("pns_vehicles").select("*").order("vehicle_number");
      if(error)return json({success:false,error:"Unable to load vehicles. Apply migration 011."},500);
      return json({success:true,vehicles:vehicles??[]});
    }
    if(body.action==="vehicle_create") {
      const number=clean(body.vehicle_number,30).toUpperCase(),type=clean(body.vehicle_type,30),fuel=clean(body.fuel_type,20)||"Diesel",odo=Number(body.odometer_km||0);
      if(!number||!["Car","Van","SUV","Pickup","Two Wheeler","Other"].includes(type)||!["Diesel","Petrol","CNG","Electric","Other"].includes(fuel)||!Number.isFinite(odo)||odo<0)return json({success:false,error:"Enter valid vehicle number, type, fuel and odometer"},400);
      const row={vehicle_number:number,vehicle_type:type,make_model:clean(body.make_model,100)||null,fuel_type:fuel,registration_date:clean(body.registration_date,10)||null,insurance_expiry:clean(body.insurance_expiry,10)||null,puc_expiry:clean(body.puc_expiry,10)||null,fitness_expiry:clean(body.fitness_expiry,10)||null,odometer_km:odo,current_location:clean(body.current_location,120)||null,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("pns_vehicles").insert(row).select("*").single();
      if(error)return json({success:false,error:"Vehicle already registered or details invalid"},409);
      await admin.from("pns_vehicle_audit_log").insert({entity_type:"vehicle",entity_id:data.id,action:"created",new_values:row,changed_by:actor});
      return json({success:true,vehicle:data},201);
    }
    if(body.action==="vehicle_fuel_create") {
      const id=clean(body.vehicle_id,50),date=clean(body.fuel_date,10),odo=Number(body.odometer_km),qty=Number(body.fuel_quantity),amount=Number(body.amount);
      if(!id||!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)||!Number.isFinite(odo)||odo<0||!Number.isFinite(qty)||qty<=0||!Number.isFinite(amount)||amount<0)return json({success:false,error:"Enter valid vehicle, date, odometer, fuel quantity and amount"},400);
      const {data:v,error:ve}=await admin.from("pns_vehicles").select("id,odometer_km,status").eq("id",id).maybeSingle();
      if(ve||!v)return json({success:false,error:"Vehicle not found"},404);
      if(odo<Number(v.odometer_km))return json({success:false,error:"Odometer cannot be less than the last recorded reading"},409);
      const job=clean(body.rt_job_id,50)||null;
      if(job){const {data:j,error:je}=await admin.from("rt_jobs").select("id").eq("id",job).maybeSingle();if(je||!j)return json({success:false,error:"RT Job not found"},404);}
      const row={vehicle_id:id,fuel_date:date,odometer_km:odo,fuel_quantity:qty,amount,fuel_station:clean(body.fuel_station,120)||null,receipt_number:clean(body.receipt_number,80)||null,rt_job_id:job,filled_by:clean(body.filled_by,100)||null,full_tank:body.full_tank===true||body.full_tank==="true",payment_mode:["Cash","Bank Transfer","UPI","Cheque","Other"].includes(body.payment_mode)?body.payment_mode:null,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("pns_vehicle_fuel_logs").insert(row).select("*").single();
      if(error)return json({success:false,error:"Unable to save fuel entry"},500);
      await admin.from("pns_vehicles").update({odometer_km:odo,updated_at:new Date().toISOString()}).eq("id",id);
      await admin.from("pns_vehicle_audit_log").insert({entity_type:"fuel",entity_id:data.id,action:"created",new_values:row,changed_by:actor});
      return json({success:true,entry:data},201);
    }
    if(body.action==="vehicle_service_create") {
      const id=clean(body.vehicle_id,50),date=clean(body.service_date,10),type=clean(body.service_type,40),amount=Number(body.amount||0),description=clean(body.description,1000);
      if(!id||!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)||!["Periodic Service","Repair","Tyre","Battery","Insurance","PUC","Fitness","Other"].includes(type)||!description||!Number.isFinite(amount)||amount<0)return json({success:false,error:"Enter valid vehicle, date, service type, description and amount"},400);
      const {data:v,error:ve}=await admin.from("pns_vehicles").select("id").eq("id",id).maybeSingle();if(ve||!v)return json({success:false,error:"Vehicle not found"},404);
      const odo=body.odometer_km===""||body.odometer_km===null||body.odometer_km===undefined?null:Number(body.odometer_km);
      if(odo!==null&&(!Number.isFinite(odo)||odo<0))return json({success:false,error:"Invalid odometer reading"},400);
      const row={vehicle_id:id,service_date:date,service_type:type,odometer_km:odo,vendor_name:clean(body.vendor_name,120)||null,description,amount,next_service_date:clean(body.next_service_date,10)||null,next_service_odometer:body.next_service_odometer?Number(body.next_service_odometer):null,invoice_reference:clean(body.invoice_reference,80)||null,rt_job_id:clean(body.rt_job_id,50)||null,remarks:clean(body.remarks,500)||null,created_by:actor};
      const {data,error}=await admin.from("pns_vehicle_service_logs").insert(row).select("*").single();
      if(error)return json({success:false,error:"Unable to save vehicle service record"},500);
      await admin.from("pns_vehicle_audit_log").insert({entity_type:"service",entity_id:data.id,action:"created",new_values:row,changed_by:actor});
      return json({success:true,entry:data},201);
    }
    if(body.action==="vehicle_allocate") {
      const id=clean(body.vehicle_id,50),from=clean(body.allocated_from,40),employee=clean(body.employee_id,30)||null,job=clean(body.rt_job_id,50)||null;
      if(!id||!from||(!employee&&!job))return json({success:false,error:"Select vehicle, start time and employee or RT Job"},400);
      const {data:v,error:ve}=await admin.from("pns_vehicles").select("id,status").eq("id",id).maybeSingle();
      if(ve||!v)return json({success:false,error:"Vehicle not found"},404);
      if(v.status==="Under Maintenance"||v.status==="Inactive")return json({success:false,error:"Vehicle is not available for allocation"},409);
      if(employee){const {data:e,error:ee}=await admin.from("employees").select("employee_id").eq("employee_id",employee).eq("employment_status","Active").maybeSingle();if(ee||!e)return json({success:false,error:"Active employee not found"},404);}
      if(job){const {data:j,error:je}=await admin.from("rt_jobs").select("id").eq("id",job).maybeSingle();if(je||!j)return json({success:false,error:"RT Job not found"},404);}
      const row={vehicle_id:id,rt_job_id:job,employee_id:employee,allocated_from:from,purpose:clean(body.purpose,300)||null,start_odometer:body.start_odometer?Number(body.start_odometer):null,created_by:actor};
      const {data,error}=await admin.from("pns_vehicle_allocations").insert(row).select("*").single();
      if(error)return json({success:false,error:"Vehicle already has an active allocation or details are invalid"},409);
      await admin.from("pns_vehicles").update({status:"Allocated",updated_at:new Date().toISOString()}).eq("id",id);
      await admin.from("pns_vehicle_audit_log").insert({entity_type:"allocation",entity_id:data.id,action:"allocated",new_values:row,changed_by:actor});
      return json({success:true,allocation:data},201);
    }
    if(body.action==="vehicle_allocation_complete") {
      const id=clean(body.allocation_id,50),end=clean(body.allocated_to,40),odo=body.end_odometer===undefined||body.end_odometer===""?null:Number(body.end_odometer);
      if(!id||!end|| (odo!==null&&(!Number.isFinite(odo)||odo<0)))return json({success:false,error:"Allocation ID, end time and valid odometer are required"},400);
      const {data:old,error:oe}=await admin.from("pns_vehicle_allocations").select("*").eq("id",id).eq("status","Active").maybeSingle();
      if(oe||!old)return json({success:false,error:"Active allocation not found"},404);
      if(odo!==null&&old.start_odometer!==null&&odo<Number(old.start_odometer))return json({success:false,error:"End odometer cannot be lower than start odometer"},400);
      const {data,error}=await admin.from("pns_vehicle_allocations").update({allocated_to:end,end_odometer:odo,status:"Completed"}).eq("id",id).eq("status","Active").select("*").single();
      if(error)return json({success:false,error:"Unable to complete allocation"},409);
      await admin.from("pns_vehicles").update({status:"Available",odometer_km:odo??undefined,updated_at:new Date().toISOString()}).eq("id",old.vehicle_id);
      await admin.from("pns_vehicle_audit_log").insert({entity_type:"allocation",entity_id:id,action:"completed",old_values:old,new_values:data,changed_by:actor});
      return json({success:true,allocation:data},200);
    }
    if(body.action==="vehicle_register") {
      const [fuel,service,allocations]=await Promise.all([
        admin.from("pns_vehicle_fuel_logs").select("*,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("fuel_date",{ascending:false}).limit(500),
        admin.from("pns_vehicle_service_logs").select("*,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("service_date",{ascending:false}).limit(500),
        admin.from("pns_vehicle_allocations").select("*,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("allocated_from",{ascending:false}).limit(500)
      ]);
      if(fuel.error||service.error||allocations.error)return json({success:false,error:"Unable to load vehicle registers"},500);
      return json({success:true,fuel: fuel.data??[],services:service.data??[],allocations:allocations.data??[]});
    }
    if(body.action==="vehicle_analytics") {
      const [vehicles,fuel,services,expenses]=await Promise.all([
        admin.from("pns_vehicles").select("*").order("vehicle_number"),
        admin.from("pns_vehicle_fuel_logs").select("*,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("odometer_km",{ascending:true}).limit(3000),
        admin.from("pns_vehicle_service_logs").select("*,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("service_date",{ascending:false}).limit(3000),
        admin.from("erp_expenses").select("id,expense_date,category,description,amount,payment_mode,reference_no,rt_job_id,rt_jobs(job_no,customer_name)").order("expense_date",{ascending:false}).limit(3000)
      ]);
      if(vehicles.error||fuel.error||services.error||expenses.error)return json({success:false,error:"Unable to load vehicle analytics. Apply migrations 011 and 012."},500);
      const today=new Date().toISOString().slice(0,10),soon=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
      const alerts=[];
      for(const v of vehicles.data??[])for(const [field,label] of [["insurance_expiry","Insurance"],["puc_expiry","PUC"],["fitness_expiry","Fitness"]]){const due=v[field];if(due&&due<=soon)alerts.push({vehicle_number:v.vehicle_number,document:label,expiry_date:due,status:due<today?"Expired":"Due within 30 days"});}
      const kmpl=[];
      for(const v of vehicles.data??[]){
        const full=(fuel.data??[]).filter(x=>x.vehicle_id===v.id&&x.full_tank).sort((a,b)=>Number(a.odometer_km)-Number(b.odometer_km));
        if(full.length>=2){const first=full[0],last=full[full.length-1],distance=Number(last.odometer_km)-Number(first.odometer_km),litres=full.slice(1).reduce((a,x)=>a+Number(x.fuel_quantity),0);kmpl.push({vehicle_number:v.vehicle_number,from_odometer:first.odometer_km,to_odometer:last.odometer_km,distance_km:distance,litres_between_full_tank_fills:litres,km_per_litre:litres>0?Math.round(distance/litres*100)/100:null,fill_count:full.length});}
        else kmpl.push({vehicle_number:v.vehicle_number,km_per_litre:null,note:"Record at least two full-tank fills to calculate mileage"});
      }
      const jobCosts=new Map();
      const addJobCost=(jobId:string|null,kind:"fuel"|"maintenance"|"other_expenses",amount:number)=>{if(!jobId)return;const x=jobCosts.get(jobId)||{fuel:0,maintenance:0,other_expenses:0,total:0};x[kind]+=Number(amount||0);x.total+=Number(amount||0);jobCosts.set(jobId,x);};
      for(const x of fuel.data??[])addJobCost(x.rt_job_id,"fuel",x.amount);
      for(const x of services.data??[])addJobCost(x.rt_job_id,"maintenance",x.amount);
      for(const x of expenses.data??[])addJobCost(x.rt_job_id,"other_expenses",x.amount);
      const jobIds=[...jobCosts.keys()];
      let jobsById=new Map();
      if(jobIds.length){const {data,error}=await admin.from("rt_jobs").select("id,job_no,customer_name,site_name").in("id",jobIds);if(error)return json({success:false,error:"Unable to load RT job cost details"},500);jobsById=new Map((data??[]).map(x=>[x.id,x]));}
      const jobCostRows=[...jobCosts.entries()].map(([id,cost])=>({...jobsById.get(id),...cost})).sort((a,b)=>b.total-a.total);
      const cashBank={Cash:0,"Bank Transfer":0,UPI:0,Cheque:0,Other:0,Unspecified:0};
      for(const x of [...(fuel.data??[]),...(services.data??[])]){const mode=String(x.payment_mode||"Unspecified");if(Object.prototype.hasOwnProperty.call(cashBank,mode))cashBank[mode as keyof typeof cashBank]+=Number(x.amount||0);else cashBank.Unspecified+=Number(x.amount||0);}
      return json({success:true,alerts,kmpl,job_costs:jobCostRows,cash_bank_vehicle_expenses:cashBank,vehicles:vehicles.data??[],fuel:fuel.data??[],services:services.data??[],general_expenses:expenses.data??[]});
    }
    if(body.action==="cash_bank_expense_report") {
      const from=clean(body.from_date,10),to=clean(body.to_date,10);
      const validDate=(x:string)=>/^\\d{4}-\\d{2}-\\d{2}$/.test(x);
      const [general,fuel,service]=await Promise.all([
        admin.from("erp_expenses").select("id,expense_date,category,description,amount,payment_mode,reference_no,rt_job_id,rt_jobs(job_no,customer_name)").order("expense_date",{ascending:false}).limit(3000),
        admin.from("pns_vehicle_fuel_logs").select("id,fuel_date,amount,payment_mode,receipt_number,rt_job_id,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("fuel_date",{ascending:false}).limit(3000),
        admin.from("pns_vehicle_service_logs").select("id,service_date,service_type,description,amount,payment_mode,invoice_reference,rt_job_id,pns_vehicles(vehicle_number),rt_jobs(job_no,customer_name)").order("service_date",{ascending:false}).limit(3000)
      ]);
      if(general.error||fuel.error||service.error)return json({success:false,error:"Unable to load cash/bank expenses. Apply migrations 011 and 012."},500);
      const generalRows:any[]=(general.data??[]) as any[];\n      const fuelRows:any[]=(fuel.data??[]) as any[];\n      const serviceRows:any[]=(service.data??[]) as any[];\n      const rows=[
        ...generalRows.map((x:any)=>({date:x.expense_date,source:"General Expense",category:x.category,description:x.description,amount:Number(x.amount),payment_mode:x.payment_mode||"Unspecified",reference:x.reference_no||"",job:x.rt_jobs?.job_no||"",vehicle:""})),
        ...fuelRows.map((x:any)=>({date:x.fuel_date,source:"Vehicle Fuel",category:"Fuel",description:x.pns_vehicles?.vehicle_number||"Vehicle fuel",amount:Number(x.amount),payment_mode:x.payment_mode||"Unspecified",reference:x.receipt_number||"",job:x.rt_jobs?.job_no||"",vehicle:x.pns_vehicles?.vehicle_number||""})),
        ...serviceRows.map((x:any)=>({date:x.service_date,source:"Vehicle Maintenance",category:x.service_type,description:x.description,amount:Number(x.amount),payment_mode:x.payment_mode||"Unspecified",reference:x.invoice_reference||"",job:x.rt_jobs?.job_no||"",vehicle:x.pns_vehicles?.vehicle_number||""}))
      ].filter(x=>(!validDate(from)||x.date>=from)&&(!validDate(to)||x.date<=to)).sort((a,b)=>b.date.localeCompare(a.date));
      const totals={Cash:0,"Bank Transfer":0,UPI:0,Cheque:0,Other:0,Unspecified:0};
      for(const x of rows){const mode=String(x.payment_mode||"Unspecified");if(Object.prototype.hasOwnProperty.call(totals,mode))totals[mode as keyof typeof totals]+=x.amount;else totals.Unspecified+=x.amount;}
      return json({success:true,rows,totals,total:rows.reduce((a,x)=>a+x.amount,0),from_date:validDate(from)?from:null,to_date:validDate(to)?to:null});
    }
    if(body.action==="dashboard_summary") {
      const today=new Date().toISOString().slice(0,10),monthStart=today.slice(0,7)+"-01";
      const [{data:jobs},{data:films},{data:invoices},{data:expenses},{data:stock},{data:leave},{data:employees}]=await Promise.all([
        admin.from("rt_jobs").select("id,status"),
        admin.from("rt_film_entries").select("film_qty,reshoot_qty,exposure_date").gte("exposure_date",monthStart).lte("exposure_date",today),
        admin.from("erp_invoices").select("grand_total,balance_due,status,invoice_date").neq("status","Cancelled").gte("invoice_date",monthStart).lte("invoice_date",today),
        admin.from("erp_expenses").select("amount,gst_amount,expense_date").gte("expense_date",monthStart).lte("expense_date",today),
        admin.from("inventory_items").select("id,item_name,item_code,current_stock,reorder_level,unit").eq("is_active",true),
        admin.from("leave_requests").select("id").eq("status","pending"),
        admin.from("employees").select("employee_id").eq("employment_status","Active")
      ]);
      const activeJobs=(jobs??[]).filter(x=>!["Completed","Cancelled"].includes(x.status)).length;
      const filmCount=(films??[]).reduce((a,x)=>a+Number(x.film_qty||0),0),reshoots=(films??[]).reduce((a,x)=>a+Number(x.reshoot_qty||0),0);
      const billed=(invoices??[]).reduce((a,x)=>a+Number(x.grand_total||0),0),outstanding=(invoices??[]).reduce((a,x)=>a+Number(x.balance_due||0),0);
      const expenseTotal=(expenses??[]).reduce((a,x)=>a+Number(x.amount||0)+Number(x.gst_amount||0),0);
      const lowStock=(stock??[]).filter(x=>Number(x.current_stock)<=Number(x.reorder_level));
      return json({success:true,as_of:today,month_start:monthStart,active_employees:employees?.length??0,active_jobs:activeJobs,pending_leaves:leave?.length??0,month_films:filmCount,month_reshoots:reshoots,month_billed:billed,month_outstanding:outstanding,month_expenses:expenseTotal,low_stock_count:lowStock.length,low_stock:lowStock.slice(0,10)});
    }
    if(body.action==="party_ledger") {
      const partyId=clean(body.party_id,50);if(!partyId)return json({success:false,error:"Party ID required"},400);
      const {data:party,error:partyError}=await admin.from("erp_parties").select("*").eq("id",partyId).maybeSingle();
      if(partyError||!party)return json({success:false,error:"Party not found"},404);
      const {data:invoices,error:invoiceError}=await admin.from("erp_invoices").select("id,invoice_no,invoice_date,grand_total,amount_received,balance_due,status").eq("party_id",partyId).order("invoice_date");
      if(invoiceError)return json({success:false,error:"Unable to load party invoices"},500);
      const ids=(invoices??[]).map(x=>x.id);
      const {data:receipts,error:receiptError}=ids.length?await admin.from("erp_receipts").select("id,receipt_no,invoice_id,receipt_date,amount,payment_mode,reference_no").in("invoice_id",ids).order("receipt_date"):{data:[],error:null};
      if(receiptError)return json({success:false,error:"Unable to load party receipts"},500);
      const lines=[...(invoices??[]).map(x=>({date:x.invoice_date,type:"Invoice",reference:x.invoice_no,debit:Number(x.grand_total),credit:0,status:x.status,id:x.id})),...(receipts??[]).map(x=>({date:x.receipt_date,type:"Receipt",reference:x.receipt_no,debit:0,credit:Number(x.amount),status:x.payment_mode,id:x.id,invoice_id:x.invoice_id}))].sort((a,b)=>a.date.localeCompare(b.date));
      let running=Number(party.opening_balance)||0;const statement=lines.map(x=>{running+=x.debit-x.credit;return {...x,running_balance:Math.round(running*100)/100};});
      return json({success:true,party,statement,closing_balance:Math.round(running*100)/100});
    }
    if(body.action==="pending_leave_list") {
      const {data,error}=await admin.from("leave_requests").select("id,request_id,employee_name,employee_phone,leave_type,from_date,to_date,reason,status,created_at").eq("status","pending").order("created_at",{ascending:false});
      if(error) return json({success:false,error:"Unable to load pending leave"},500);
      return json({success:true,requests:data??[]});
    }
    if(body.action==="leave_balance_preview") {
      const year=body.year??new Date().getUTCFullYear();
      if(!validYear(year)) return json({success:false,error:"Invalid leave year"},400);
      const yearStart=`${year}-01-01`,yearEnd=`${year}-12-31`;
      const [{data:employees,error:empError},{data:leaves,error:leaveError}]=await Promise.all([
        admin.from("employees").select("employee_id,employee_name,mobile_number,weekly_off,cl_entitlement,sl_entitlement,el_entitlement,employment_status").order("employee_id"),
        admin.from("leave_requests").select("employee_phone,leave_type,from_date,to_date,status").eq("status","approved").lte("from_date",yearEnd).gte("to_date",yearStart)
      ]);
      if(empError||leaveError)return json({success:false,error:"Unable to calculate leave preview"},500);
      const rows=(employees??[]).map(emp=>{
        let cl=0,sl=0,el=0,emergency=0; const phone=normalizePhone(emp.mobile_number);
        for(const leave of leaves??[]) { if(normalizePhone(leave.employee_phone)!==phone)continue; const off=days.includes(emp.weekly_off??"")?emp.weekly_off!:"Sunday"; const n=workingDays(leave.from_date,leave.to_date,off,year); const type=String(leave.leave_type).toUpperCase(); if(type==="CL")cl+=n;else if(type==="SL")sl+=n;else if(type==="EL")el+=n;else if(type==="EMERGENCY")emergency+=n; }
        const ce=Number(emp.cl_entitlement??12),se=Number(emp.sl_entitlement??6),ee=Number(emp.el_entitlement??13);
        return {employee_id:emp.employee_id,employee_name:emp.employee_name,weekly_off:emp.weekly_off,employment_status:emp.employment_status,cl_entitlement:ce,cl_used:cl,cl_balance:Math.max(0,ce-cl),sl_entitlement:se,sl_used:sl,sl_balance:Math.max(0,se-sl),el_entitlement:ee,el_used:el,el_balance:Math.max(0,ee-el),emergency_used:emergency};
      });
      return json({success:true,year,read_only:true,calculation:"Approved working days excluding weekly off; exact normalized phone match",employees:rows});
    }
    return json({success:false,error:"Action not available"},400);
  } catch(error) { console.error("erp-owner error",error); return json({success:false,error:"Internal server error"},500); }
});
