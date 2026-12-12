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
