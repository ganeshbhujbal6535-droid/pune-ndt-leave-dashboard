import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("PNS_ALLOWED_ORIGIN") ?? "https://pune-ndt-leave-dashboard.vercel.app",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});
const validYear = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 2000 && n <= 2100;
const normalizePhone = (v: unknown) => String(v ?? "").replace(/\D/g, "");
function workingDays(from: string, to: string, weeklyOff: string, year: number) {
  const start = new Date(Math.max(Date.parse(from+"T00:00:00Z"), Date.UTC(year,0,1)));
  const end = new Date(Math.min(Date.parse(to+"T00:00:00Z"), Date.UTC(year,11,31)));
  let count=0;
  for(let t=start.getTime();t<=end.getTime();t+=86400000) {
    if(new Date(t).getUTCDay() !== days.indexOf(weeklyOff)) count++;
  }
  return count;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ success:false, error:"Method not allowed" },405);

  try {
    const url=Deno.env.get("SUPABASE_URL");
    const anon=Deno.env.get("PNS_ANON_KEY");
    const service=Deno.env.get("PNS_SERVICE_ROLE_KEY");
    const ownerId=Deno.env.get("PNS_OWNER_USER_ID");
    if(!url || !anon || !service || !ownerId) return json({success:false,error:"Owner backend environment is incomplete"},500);

    const authHeader=req.headers.get("Authorization") ?? "";
    if(!authHeader.startsWith("Bearer ")) return json({success:false,error:"Login required"},401);
    const token=authHeader.slice(7);
    const authClient=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:authData,error:authError}=await authClient.auth.getUser(token);
    if(authError || !authData.user || authData.user.id !== ownerId) return json({success:false,error:"Owner access denied"},403);

    const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const body=await req.json().catch(()=>null);
    if(!body || typeof body.action!=="string") return json({success:false,error:"Invalid request"},400);

    if(body.action==="health") return json({success:true,service:"erp-owner",owner_verified:true,mode:"read-only-foundation"});

    if(body.action==="employee_list") {
      const {data,error}=await admin.from("employees")
        .select("id,employee_id,employee_name,mobile_number,designation,joining_date,weekly_off,cl_entitlement,sl_entitlement,el_entitlement,employment_status")
        .order("employee_id");
      if(error) return json({success:false,error:"Unable to load employees"},500);
      return json({success:true,employees:data ?? []});
    }

    if(body.action==="pending_leave_list") {
      const {data,error}=await admin.from("leave_requests")
        .select("id,request_id,employee_name,employee_phone,leave_type,from_date,to_date,reason,status,created_at")
        .eq("status","pending").order("created_at",{ascending:false});
      if(error) return json({success:false,error:"Unable to load pending leave"},500);
      return json({success:true,requests:data ?? []});
    }

    // Read-only preview. Does not upsert or modify leave_balance.
    if(body.action==="leave_balance_preview") {
      const year=body.year ?? new Date().getUTCFullYear();
      if(!validYear(year)) return json({success:false,error:"Invalid leave year"},400);
      const yearStart=`${year}-01-01`, yearEnd=`${year}-12-31`;
      const [{data:employees,error:empError},{data:leaves,error:leaveError}]=await Promise.all([
        admin.from("employees").select("employee_id,employee_name,mobile_number,weekly_off,cl_entitlement,sl_entitlement,el_entitlement,employment_status").order("employee_id"),
        admin.from("leave_requests").select("employee_phone,leave_type,from_date,to_date,status").eq("status","approved").lte("from_date",yearEnd).gte("to_date",yearStart)
      ]);
      if(empError || leaveError) return json({success:false,error:"Unable to calculate leave preview"},500);
      const rows=(employees ?? []).map(emp=>{
        let cl=0,sl=0,el=0,emergency=0;
        const phone=normalizePhone(emp.mobile_number);
        for(const leave of leaves ?? []) {
          // Exact normalized number only; no last-10-digit matching.
          if(normalizePhone(leave.employee_phone)!==phone) continue;
          const off=days.includes(emp.weekly_off ?? "") ? emp.weekly_off! : "Sunday";
          const n=workingDays(leave.from_date,leave.to_date,off,year);
          const type=String(leave.leave_type).toUpperCase();
          if(type==="CL") cl+=n; else if(type==="SL") sl+=n; else if(type==="EL") el+=n; else if(type==="EMERGENCY") emergency+=n;
        }
        const ce=Number(emp.cl_entitlement ?? 12), se=Number(emp.sl_entitlement ?? 6), ee=Number(emp.el_entitlement ?? 13);
        return {employee_id:emp.employee_id,employee_name:emp.employee_name,weekly_off:emp.weekly_off,employment_status:emp.employment_status,cl_entitlement:ce,cl_used:cl,cl_balance:Math.max(0,ce-cl),sl_entitlement:se,sl_used:sl,sl_balance:Math.max(0,se-sl),el_entitlement:ee,el_used:el,el_balance:Math.max(0,ee-el),emergency_used:emergency};
      });
      return json({success:true,year,read_only:true,calculation:"Approved working days excluding weekly off; exact normalized phone match",employees:rows});
    }

    return json({success:false,error:"Action not available in read-only foundation"},400);
  } catch (error) {
    console.error("erp-owner error",error);
    return json({success:false,error:"Internal server error"},500);
  }
});
