import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Activity, BadgeIndianRupee, BriefcaseBusiness, CalendarDays, ClipboardCheck, ClipboardList, Factory, FileText, Gauge, LayoutDashboard, LogOut, Menu, Package, Search, Settings, ShieldCheck, Users, Wallet, X } from "lucide-react";

const items=[
["dashboard","Dashboard","Overview",LayoutDashboard,"Active"],
["hr","HR & Employees","People",Users,"Implemented"],
["attendance","Attendance & Shifts","People",CalendarDays,"Preview"],
["leave","Leave Management","People",ClipboardCheck,"Existing module"],
["incentives","Incentives","People",BadgeIndianRupee,"Preview"],
["payroll","Payroll & Payslips","Finance",Wallet,"Preview"],
["finance","Accounts & Invoices","Finance",BadgeIndianRupee,"Preview"],
["customers","Customers & Sites","Operations",BriefcaseBusiness,"Preview"],
["rtjobs","RT Job Management","Operations",Factory,"Preview"],
["reports","RT Reports & QC","Operations",FileText,"Preview"],
["inventory","Inventory & Equipment","Operations",Package,"Preview"],
["settings","Settings & Access","Administration",Settings,"Preview"]
];
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase=url&&key?createClient(url,key):null;

function Stat({title,value,sub,Icon}){return <article className="stat"><div className="stat-head">{title}<span><Icon size={18}/></span></div><b>{value}</b><small>{sub}</small></article>}


function EmployeeMaster({client}){
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[query,setQuery]=useState(""),[notice,setNotice]=useState("");
 const blank={employee_id:"",employee_name:"",mobile_number:"",designation:"",joining_date:"",weekly_off:"Sunday",fixed_monthly_salary:"0",bank_name:"",bank_account_last4:"",ifsc_code:""};
 const [form,setForm]=useState(blank),[editing,setEditing]=useState("");
 async function call(action,extra={}){const {data,error}=await client.functions.invoke("erp-admin",{body:{action,...extra}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");return data;}
 async function load(){setLoading(true);setNotice("");try{const d=await call("employee_list");setRows(d.employees||[]);}catch(e){setNotice("कर्मचारी यादी लोड झाली नाही: "+e.message);}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 const filtered=rows.filter(x=>[x.employee_id,x.employee_name,x.mobile_number,x.designation].some(v=>(v||"").toLowerCase().includes(query.toLowerCase())));
 function change(k,v){setForm(p=>({...p,[k]:v}));}
 function edit(x){setEditing(x.id);setForm({employee_id:x.employee_id||"",employee_name:x.employee_name||"",mobile_number:x.mobile_number||"",designation:x.designation||"",joining_date:x.joining_date||"",weekly_off:x.weekly_off||"Sunday",fixed_monthly_salary:String(x.fixed_monthly_salary||0),bank_name:x.bank_name||"",bank_account_last4:x.bank_account_last4||"",ifsc_code:x.ifsc_code||""});}
 function reset(){setEditing("");setForm(blank);}
 async function save(e){e.preventDefault();if(!/^\d{10,15}$/.test(form.mobile_number.replace(/\D/g,""))){setNotice("कृपया योग्य मोबाइल नंबर टाका.");return;}setSaving(true);setNotice("");try{const payload={...form,mobile_number:form.mobile_number.replace(/\D/g,"")};await call(editing?"employee_update":"employee_create",editing?{id:editing,...payload}:payload);reset();await load();setNotice(editing?"कर्मचारी माहिती अपडेट झाली.":"नवीन कर्मचारी नोंदवला.");}catch(e){setNotice("सेव्ह करता आले नाही: "+e.message);}finally{setSaving(false);}}
 async function status(x){const next=x.employment_status==="Active"?"Inactive":"Active";if(!confirm(x.employee_name+" यांचा status "+next+" करायचा?"))return;try{await call("employee_status",{id:x.id,employment_status:next});await load();setNotice("कर्मचारी status अपडेट झाला.");}catch(e){setNotice("Status बदलता आला नाही: "+e.message);}}
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit"};
 return <div style={{display:"grid",gap:18}}>
  <section className="panel">
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>{editing?"Edit Employee":"Employee Registration"}</h2><p className="muted" style={{margin:0}}>मूळ Employee Master सुरक्षित server-side leave-admin द्वारे वापरला जातो.</p></div><span className="pill ready">{rows.length} Employees</span></div>
   <form onSubmit={save} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginTop:18}}>
    <label>Employee ID<input style={field} required value={form.employee_id} onChange={e=>change("employee_id",e.target.value.trim())} placeholder="PNS016"/></label>
    <label>Employee Name<input style={field} required value={form.employee_name} onChange={e=>change("employee_name",e.target.value)} placeholder="Full name"/></label>
    <label>Mobile Number<input style={field} required value={form.mobile_number} onChange={e=>change("mobile_number",e.target.value)} placeholder="10 digit mobile"/></label>
    <label>Designation<input style={field} value={form.designation} onChange={e=>change("designation",e.target.value)} placeholder="RT Technician / Level II"/></label>
    <label>Joining Date<input style={field} type="date" value={form.joining_date} onChange={e=>change("joining_date",e.target.value)}/></label>
    <label>Monthly Fixed Salary (₹)<input style={field} type="number" min="0" step="0.01" value={form.fixed_monthly_salary} onChange={e=>change("fixed_monthly_salary",e.target.value)}/></label>
    <label>Bank Name<input style={field} value={form.bank_name} onChange={e=>change("bank_name",e.target.value)} placeholder="Bank name"/></label>
    <label>Bank Account Last 4 Digits<input style={field} inputMode="numeric" maxLength={4} value={form.bank_account_last4} onChange={e=>change("bank_account_last4",e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="1234"/></label>
    <label>IFSC Code<input style={field} value={form.ifsc_code} onChange={e=>change("ifsc_code",e.target.value.toUpperCase())} placeholder="ABCD0123456"/></label>
    <label>Weekly Off<select style={field} value={form.weekly_off} onChange={e=>change("weekly_off",e.target.value)}>{["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map(d=><option key={d}>{d}</option>)}</select></label>
    <div style={{display:"flex",gap:8,alignItems:"end"}}><button disabled={saving} type="submit">{saving?"Saving...":editing?"Update Employee":"Add Employee"}</button>{editing&&<button type="button" className="secondary" onClick={reset}>Cancel</button>}</div>
   </form>
   {notice&&<p role="status" style={{marginTop:12}}>{notice}</p>}
  </section>
  <section className="panel">
   <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Employee Directory</h3><p className="muted">Search, edit and manage employment status.</p></div><input style={{...field,maxWidth:300}} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search ID, name, mobile..."/><button className="secondary" onClick={load}>Refresh</button></div>
   {loading?<p>कर्मचारी यादी लोड होत आहे...</p>:filtered.length===0?<p className="muted">कर्मचारी सापडले नाहीत.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:720}}><thead><tr>{["Employee ID","Name","Mobile","Designation","Monthly Salary","Bank","Weekly Off","Status","Action"].map(h=><th key={h} style={{textAlign:"left",padding:10,borderBottom:"1px solid var(--border,#ddd)"}}>{h}</th>)}</tr></thead><tbody>{filtered.map(x=><tr key={x.id}>{[x.employee_id,x.employee_name,x.mobile_number,x.designation||"—","₹"+Number(x.fixed_monthly_salary||0).toLocaleString("en-IN"),(x.bank_name||"—")+(x.bank_account_last4?" ••••"+x.bank_account_last4:""),x.weekly_off||"Sunday",x.employment_status||"—"].map((v,i)=><td key={i} style={{padding:10,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}<td style={{padding:10,borderBottom:"1px solid var(--border,#eee)",whiteSpace:"nowrap"}}><button className="secondary" onClick={()=>edit(x)}>Edit</button> <button className="secondary" onClick={()=>status(x)}>{x.employment_status==="Active"?"Deactivate":"Activate"}</button></td></tr>)}</tbody></table></div>}
  </section>
 </div>;
}


function AttendanceWorkspace({client}){
 const [employees,setEmployees]=useState([]),[shifts,setShifts]=useState([]),[rows,setRows]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const [date,setDate]=useState(new Date().toLocaleDateString("en-CA"));
 const [employee,setEmployee]=useState(""),[status,setStatus]=useState("Present"),[shift,setShift]=useState(""),[inTime,setInTime]=useState("08:00"),[outTime,setOutTime]=useState("20:00"),[breakMins,setBreakMins]=useState("60"),[remarks,setRemarks]=useState("");
 async function call(action,extra={}){const {data,error}=await client.functions.invoke("erp-admin",{body:{action,...extra}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");return data;}
 async function loadAttendance(){setLoading(true);setNotice("");try{const d=await call("attendance_list",{from:date,to:date});setRows(d.attendance||[]);}catch(e){setNotice("Attendance यादी लोड झाली नाही: "+e.message);}finally{setLoading(false);}}
 useEffect(()=>{let live=true;(async()=>{try{const [d,sd]=await Promise.all([call("employee_list"),call("shifts_list")]);if(live){const active=(d.employees||[]).filter(x=>x.employment_status==="Active");setEmployees(active);setShifts(sd.shifts||[]);if(active[0])setEmployee(active[0].employee_id);if(sd.shifts?.[0]){setShift(sd.shifts[0].id);setInTime(sd.shifts[0].start_time?.slice(0,5)||"08:00");setOutTime(sd.shifts[0].end_time?.slice(0,5)||"20:00");setBreakMins(String(sd.shifts[0].break_minutes??60));}}}catch(e){if(live)setNotice("कर्मचारी यादी मिळाली नाही: "+e.message);}finally{if(live)setLoading(false);}})();return()=>{live=false};},[client]);
 useEffect(()=>{loadAttendance();},[date,client]);
 const duration=(()=>{if(status!=="Present"&&status!=="Half Day")return 0;const [ih,im]=inTime.split(":").map(Number),[oh,om]=outTime.split(":").map(Number);let mins=oh*60+om-(ih*60+im);if(mins<0)mins+=1440;return Math.max(0,mins-Math.max(0,Number(breakMins)||0));})();
 const hours=(duration/60).toFixed(2), overtime=Math.max(0,duration-720);
 async function save(e){e.preventDefault();const emp=employees.find(x=>x.employee_id===employee);if(!emp){setNotice("कृपया कर्मचारी निवडा.");return;}if((status==="Present"||status==="Half Day")&&duration<=0){setNotice("कृपया योग्य Check-in आणि Check-out वेळ टाका.");return;}setSaving(true);setNotice("");try{const isWorking=status==="Present"||status==="Half Day";const checkIn=isWorking?date+"T"+inTime+":00+05:30":null;let outDate=date;if(isWorking&&outTime<inTime){const d=new Date(date+"T00:00:00+05:30");d.setDate(d.getDate()+1);outDate=d.toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});}const checkOut=isWorking?outDate+"T"+outTime+":00+05:30":null;await call("attendance_save",{employee_id:employee,attendance_date:date,shift_id:shift||null,attendance_status:status,check_in:checkIn,check_out:checkOut,break_minutes:Number(breakMins)||0,worked_minutes:duration,overtime_minutes:overtime,remarks});setNotice("Attendance Database मध्ये सेव्ह झाली.");await loadAttendance();}catch(e){setNotice("Attendance सेव्ह झाली नाही: "+e.message);}finally{setSaving(false);}}
 async function approve(x){try{await call("attendance_approve",{id:x.id,approved_overtime_minutes:Number(x.overtime_minutes)||0});setNotice("OT मंजुरी सेव्ह झाली.");await loadAttendance();}catch(e){setNotice("OT मंजूर करता आले नाही: "+e.message);}}
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit"};
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><h2 style={{marginTop:0}}>Daily Attendance Entry</h2><p className="muted">नोंद Development Database मध्ये सेव्ह होईल. त्याच कर्मचारी आणि तारखेची नोंद पुन्हा सेव्ह केल्यास अपडेट होईल.</p>
   <form onSubmit={save} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
    <label>Attendance Date<input style={field} type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label>Employee<select style={field} required value={employee} onChange={e=>setEmployee(e.target.value)}>{employees.map(x=><option key={x.employee_id} value={x.employee_id}>{x.employee_id} — {x.employee_name}</option>)}</select></label>
    <label>Shift<select style={field} value={shift} onChange={e=>{const id=e.target.value;setShift(id);const s=shifts.find(x=>x.id===id);if(s){setInTime(s.start_time?.slice(0,5)||"08:00");setOutTime(s.end_time?.slice(0,5)||"20:00");setBreakMins(String(s.break_minutes??0));}}}><option value="">Manual / No Shift Master</option>{shifts.map(s=><option key={s.id} value={s.id}>{s.shift_name} ({s.start_time?.slice(0,5)}–{s.end_time?.slice(0,5)})</option>)}</select></label>
    <label>Attendance Status<select style={field} value={status} onChange={e=>setStatus(e.target.value)}>{["Present","Absent","Weekly Off","Holiday","Leave","Half Day"].map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Check-in<input style={field} type="time" value={inTime} onChange={e=>setInTime(e.target.value)} disabled={status!=="Present"&&status!=="Half Day"}/></label>
    <label>Check-out<input style={field} type="time" value={outTime} onChange={e=>setOutTime(e.target.value)} disabled={status!=="Present"&&status!=="Half Day"}/></label>
    <label>Break (minutes)<input style={field} type="number" min="0" value={breakMins} onChange={e=>setBreakMins(e.target.value)} disabled={status!=="Present"&&status!=="Half Day"}/></label>
    <label>Remarks<input style={field} value={remarks} onChange={e=>setRemarks(e.target.value)} placeholder="Optional"/></label>
    <div style={{gridColumn:"1/-1",display:"flex",gap:16,flexWrap:"wrap",alignItems:"center"}}><span><b>Worked:</b> {hours} hrs</span><span><b>OT preview:</b> {(overtime/60).toFixed(2)} hrs (above 12 hrs)</span><button type="submit" disabled={saving||!employees.length}>{saving?"Saving...":"Save Attendance"}</button></div>
   </form>
   {notice&&<p role="status">{notice}</p>}
  </section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Saved Attendance Register</h3><p className="muted">निवडलेल्या तारखेच्या Database नोंदी.</p></div><span className="pill">{rows.length} Records</span><button className="secondary" onClick={loadAttendance}>Refresh</button></div>
   {loading?<p>Attendance लोड होत आहे...</p>:rows.length===0?<p className="muted">या तारखेसाठी नोंदी उपलब्ध नाहीत.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:900}}><thead><tr>{["Date","Employee","Shift","Status","In","Out","Hours","OT","Approved OT","Remarks","Action"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{rows.map(x=>{const emp=Array.isArray(x.employees)?x.employees[0]:x.employees;const sh=Array.isArray(x.attendance_shifts)?x.attendance_shifts[0]:x.attendance_shifts;return <tr key={x.id}>{[x.attendance_date,emp?.employee_code||"—",sh?.shift_name||"Manual",x.attendance_status,x.check_in?new Date(x.check_in).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"}):"—",x.check_out?new Date(x.check_out).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"}):"—",((x.worked_minutes||0)/60).toFixed(2),((x.overtime_minutes||0)/60).toFixed(2),((x.approved_overtime_minutes||0)/60).toFixed(2),x.remarks||"—"].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}<td><button className="secondary" onClick={()=>approve(x)}>Approve OT</button></td></tr>})}</tbody></table></div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>महत्त्वाची नोंद</h3><p className="muted">Attendance आणि OT नोंदी Development Database मध्ये सेव्ह होतात. Shift Master मधील नोंद निवडल्यास तिचा Shift ID Attendance सोबत सेव्ह होतो.</p></section>
 </div>;
}

function IncentiveWorkspace({client}){
 const [employees,setEmployees]=useState([]),[entries,setEntries]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const [date,setDate]=useState(new Date().toLocaleDateString("en-CA")),[job,setJob]=useState(""),[customer,setCustomer]=useState("");
 const [teamSize,setTeamSize]=useState("1"),[operator1,setOperator1]=useState(""),[operator2,setOperator2]=useState(""),[films,setFilms]=useState("");
 async function call(action,extra={}){const {data,error}=await client.functions.invoke("erp-admin",{body:{action,...extra}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");return data;}
 async function loadEntries(){try{const d=await call("incentive_list");setEntries(d.incentives||[]);}catch(e){setNotice("Incentive Register लोड झाली नाही: "+e.message);}}
 useEffect(()=>{let live=true;(async()=>{try{const d=await call("employee_list");if(live){const list=(d.employees||[]).filter(x=>x.employment_status==="Active");setEmployees(list);if(list[0])setOperator1(list[0].employee_id);if(list[1])setOperator2(list[1].employee_id);}const v=await call("incentive_list");if(live)setEntries(v.incentives||[]);}catch(e){if(live)setNotice("माहिती लोड झाली नाही: "+e.message);}finally{if(live)setLoading(false);}})();return()=>{live=false};},[client]);
 const count=Math.max(0,Math.floor(Number(films)||0)),eligible=teamSize==="2"?Math.max(0,count-60):count,perPerson=eligible*(teamSize==="2"?7:10),total=perPerson*(teamSize==="2"?2:1);
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit"};
 const money=n=>"₹"+Number(n||0).toLocaleString("en-IN",{maximumFractionDigits:2});
 async function add(){if(!count){setNotice("कृपया Film Quantity टाका.");return;}if(!operator1||(teamSize==="2"&&(!operator2||operator1===operator2))){setNotice("कृपया वेगळे दोन कर्मचारी निवडा.");return;}setSaving(true);setNotice("");try{const d=await call("incentive_create",{incentive_date:date,job_reference:job.trim(),customer_site:customer.trim(),team_size:Number(teamSize),film_quantity:count,employee_ids:teamSize==="2"?[operator1,operator2]:[operator1]});setNotice("Incentive नोंद Development Database मध्ये Draft म्हणून सेव्ह झाली. प्रति कर्मचारी "+money(d.per_person_amount)+".");setFilms("");await loadEntries();}catch(e){setNotice("Incentive सेव्ह झाली नाही: "+e.message);}finally{setSaving(false);}}
 async function approve(x){try{await call("incentive_approve",{id:x.id});setNotice("Incentive मंजूर झाली.");await loadEntries();}catch(e){setNotice("मंजुरी झाली नाही: "+e.message);}}
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>RT Film Incentive Register</h2><p className="muted" style={{margin:0}}>Pune NDT Services — मंजूर incentive नियम.</p></div><span className="pill ready">Database Connected</span></div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:12,marginTop:18}}><div><b>Single Operator</b><p className="muted">पहिल्या Film पासून ₹10 / Film / Operator.</p></div><div><b>2-Person Team</b><p className="muted">पहिल्या 60 Films वर ₹0. त्यानंतर ₹7 / Film / Person (₹14 Team).</p></div></div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>New Incentive Entry</h3>
   {loading?<p>कर्मचारी यादी लोड होत आहे...</p>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
    <label>RT Date<input style={field} type="date" value={date} onChange={e=>setDate(e.target.value)} required/></label>
    <label>RT Job / Report No.<input style={field} value={job} onChange={e=>setJob(e.target.value)} placeholder="PNS/RT/2026/001"/></label>
    <label>Customer / Site<input style={field} value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Customer / Site name"/></label>
    <label>Team Type<select style={field} value={teamSize} onChange={e=>setTeamSize(e.target.value)}><option value="1">Single Operator</option><option value="2">2-Person Team</option></select></label>
    <label>{teamSize==="2"?"Operator 1":"Operator"}<select style={field} value={operator1} onChange={e=>setOperator1(e.target.value)}>{employees.map(x=><option key={x.employee_id} value={x.employee_id}>{x.employee_id} — {x.employee_name}</option>)}</select></label>
    {teamSize==="2"&&<label>Operator 2<select style={field} value={operator2} onChange={e=>setOperator2(e.target.value)}>{employees.filter(x=>x.employee_id!==operator1).map(x=><option key={x.employee_id} value={x.employee_id}>{x.employee_id} — {x.employee_name}</option>)}</select></label>}
    <label>Total RT Films<input style={field} type="number" min="1" step="1" value={films} onChange={e=>setFilms(e.target.value)} required placeholder="Enter total films"/></label>
   </div>}
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10,marginTop:16}}><div className="stat"><small>Total Films</small><b>{count}</b></div><div className="stat"><small>Eligible Films</small><b>{eligible}</b></div><div className="stat"><small>Per Person</small><b>{money(perPerson)}</b></div><div className="stat"><small>Total Team Incentive</small><b>{money(total)}</b></div></div>
   {teamSize==="2"&&count<=60&&<p className="muted">2-Person Team साठी 60 Films पर्यंत Incentive लागू नाही.</p>}
   <button onClick={add} disabled={loading||saving||!employees.length||!count} style={{marginTop:14}}>{saving?"Saving...":"Save Incentive Draft"}</button>
   {notice&&<p role="status">{notice}</p>}
  </section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Incentive Register</h3><p className="muted">नोंदी Development Database मध्ये सेव्ह आहेत. Payroll साठी फक्त Approved नोंदी वापरायच्या.</p></div><span className="pill">{entries.length} Entries</span><button className="secondary" onClick={loadEntries}>Refresh</button></div>
   {entries.length===0?<p className="muted">अद्याप Incentive नोंदी नाहीत.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:850}}><thead><tr>{["Date","Employee","Team","Films","Eligible","Rate","Amount","Status","Action"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{entries.map(x=>{const emp=Array.isArray(x.employees)?x.employees[0]:x.employees;return <tr key={x.id}>{[x.incentive_date,emp?.employee_code+" — "+(emp?.full_name||""),x.team_size+" Person",x.film_quantity,x.eligible_film_quantity,money(x.rate_per_film),money(x.incentive_amount),x.approval_status].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}<td>{x.approval_status==="Draft"&&<button className="secondary" onClick={()=>approve(x)}>Approve</button>}</td></tr>})}</tbody></table></div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>महत्त्वाची नोंद</h3><p className="muted">प्रत्येक Operator साठी स्वतंत्र Draft row सेव्ह होते. Single Operator ₹10/Film; 2-Person Team पहिल्या 60 Films वगळून ₹7/Film/Person. मंजुरी Owner कडूनच होते. Payroll integration पुढील टप्प्यात जोडले जाईल.</p></section>
 </div>;
}

function PayrollWorkspace({client}){
 const [employees,setEmployees]=useState([]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
 const [month,setMonth]=useState(new Date().toLocaleDateString("en-CA").slice(0,7)),[employee,setEmployee]=useState("");
 const [payable,setPayable]=useState("26"),[monthly,setMonthly]=useState("0"),[otRate,setOtRate]=useState("0"),[advance,setAdvance]=useState("0"),[pf,setPf]=useState("0"),[esi,setEsi]=useState("0"),[pt,setPt]=useState("0"),[tds,setTds]=useState("0"),[deduction,setDeduction]=useState("0");
 const [preview,setPreview]=useState(null),[entries,setEntries]=useState([]),[period,setPeriod]=useState(null);
 async function call(action,extra={}){const {data,error}=await client.functions.invoke("erp-admin",{body:{action,...extra}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");return data;}
 useEffect(()=>{let live=true;(async()=>{try{const d=await call("employee_list");if(live){const list=(d.employees||[]).filter(x=>x.employment_status==="Active");setEmployees(list);if(list[0])setEmployee(list[0].employee_id);}}catch(e){if(live)setNotice("कर्मचारी यादी मिळाली नाही: "+e.message);}finally{if(live)setLoading(false);}})();return()=>{live=false};},[client]);
 async function loadRegister(){try{const d=await call("payroll_list",{month});setPeriod(d.period);setEntries(d.entries||[]);}catch(e){setNotice("Payroll Register लोड झाली नाही: "+e.message);}}
 useEffect(()=>{if(month)loadRegister();},[month,client]);
 useEffect(()=>{if(!employee||!month||!payable)return;let live=true;(async()=>{try{const d=await call("payroll_preview",{employee_id:employee,month,payable_days:Number(payable)});if(live){setPreview(d);setMonthly(String(d.fixed_salary||0));}}catch(e){if(live){setPreview(null);setNotice("Payroll माहिती मिळाली नाही: "+e.message);}}})();return()=>{live=false};},[employee,month,payable,client]);
 const num=v=>Math.max(0,Number(v)||0),salary=num(monthly),days=num(payable),paid=Number(preview?.paid_days||0),otHours=Number(preview?.approved_overtime_hours||0),inc=Number(preview?.approved_incentive||0),earned=days?salary*Math.min(paid,days)/days:0,overtime=otHours*num(otRate),gross=earned+overtime+inc,totalDed=num(advance)+num(pf)+num(esi)+num(pt)+num(tds)+num(deduction),net=gross-totalDed;
 const money=n=>"₹"+Number(n||0).toLocaleString("en-IN",{maximumFractionDigits:2});
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit"};
 const input=(label,value,set,step="0.01")=><label>{label}<input style={field} type="number" min="0" step={step} value={value} onChange={e=>set(e.target.value)}/></label>;
 async function save(){if(!preview||!salary||!days){setNotice("कर्मचारी, पगार आणि Payable Days तपासा.");return;}if(paid>days){setNotice("Attendance Paid Days हे Payable Days पेक्षा जास्त आहेत. आधी Attendance तपासा.");return;}if(net<0){setNotice("एकूण कपात Gross Earnings पेक्षा जास्त असू शकत नाही.");return;}setSaving(true);setNotice("");try{const d=await call("payroll_save",{employee_id:employee,month,payable_days:days,fixed_salary:salary,overtime_rate:num(otRate),advance_recovery:num(advance),pf_deduction:num(pf),esi_deduction:num(esi),professional_tax:num(pt),tds_deduction:num(tds),other_deductions:num(deduction)});setNotice("Payroll entry Database मध्ये सेव्ह झाली. Net Pay: "+money(d.calculation.net_amount));await loadRegister();}catch(e){setNotice("Payroll सेव्ह झाली नाही: "+e.message);}finally{setSaving(false);}}
 async function approve(){if(!period||!entries.length)return;try{await call("payroll_approve",{month});setNotice("या महिन्याचे Payroll Owner कडून Approved झाले.");await loadRegister();}catch(e){setNotice("Payroll मंजूर झाले नाही: "+e.message);}}
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><h2 style={{margin:"0 0 5px"}}>Payroll & Payslip Register</h2><p className="muted" style={{margin:0}}>Attendance, Approved OT आणि Approved Incentive वर आधारित वेतन गणना. Payroll Database मध्ये सेव्ह होते.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:16}}>
    <label>Salary Month<input style={field} type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
    <label>Employee<select style={field} value={employee} onChange={e=>setEmployee(e.target.value)}>{employees.map(e=><option key={e.employee_id} value={e.employee_id}>{e.employee_id} — {e.employee_name}</option>)}</select></label>
    {input("Payable Days",payable,setPayable,"1")}
    {input("Fixed Monthly Salary (₹)",monthly,setMonthly)}
    {input("OT Rate per Hour (₹)",otRate,setOtRate)}
    {input("Advance Recovery (₹)",advance,setAdvance)}
    {input("PF Deduction (₹)",pf,setPf)}
    {input("ESI Deduction (₹)",esi,setEsi)}
    {input("Professional Tax (₹)",pt,setPt)}
    {input("TDS Deduction (₹)",tds,setTds)}
    {input("Other Deductions (₹)",deduction,setDeduction)}
   </div>
   {loading&&<p>कर्मचारी यादी लोड होत आहे...</p>}
   {preview&&<div style={{marginTop:16}}><p className="muted">Attendance नोंदी: {preview.attendance_records} | Paid Days: {paid} | Approved OT: {otHours.toFixed(2)} तास | Approved Incentive: {money(inc)}</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:10}}>
     {[["Earned Salary",earned],["Approved OT",overtime],["Approved Incentive",inc],["Gross Earnings",gross],["Total Deductions",totalDed],["Net Pay",net]].map(([k,v])=><div className="stat" key={k}><small>{k}</small><b>{money(v)}</b></div>)}
    </div>
   </div>}
   <p className="muted">Paid Days: Present = 1, Half Day = 0.5. OT आणि Incentive फक्त Approved नोंदींमधून घेतले जातात. Statutory deductions सध्या Owner ने तपासून manual भरायच्या आहेत.</p>
   <button onClick={save} disabled={loading||saving||!preview||!employee||!salary}>{saving?"Saving...":"Save Employee Payroll Draft"}</button>
   {notice&&<p role="status">{notice}</p>}
  </section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h3 style={{margin:0}}>Monthly Payroll Register — {month}</h3><p className="muted">सर्व कर्मचारी नोंदी सेव्ह झाल्यावर Owner Approval द्या.</p></div><span className="pill">{entries.length} Employees</span><button className="secondary" onClick={loadRegister}>Refresh</button></div>
   {period&&<p><b>Period Status:</b> {period.status}</p>}
   {entries.length===0?<p className="muted">या महिन्याचे Payroll entries अजून सेव्ह नाहीत.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:900}}><thead><tr>{["Employee","Paid Days","OT Hours","Incentive","Gross","Deductions","Net Pay","Payment"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{entries.map(x=>{const emp=Array.isArray(x.employees)?x.employees[0]:x.employees;return <tr key={x.id}>{[emp?.employee_code+" — "+(emp?.full_name||""),x.paid_days,x.overtime_hours,money(x.incentive_amount),money(x.gross_amount),money(Number(x.advance_recovery)+Number(x.pf_deduction)+Number(x.esi_deduction)+Number(x.professional_tax)+Number(x.tds_deduction)+Number(x.other_deductions)),money(x.net_amount),x.payment_status].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}</tr>})}</tbody></table></div>}
   {period?.status==="Draft"&&entries.length>0&&<button onClick={approve} style={{marginTop:14}}>Approve Monthly Payroll</button>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Payroll Controls</h3><ul className="muted"><li>Payroll is saved as Draft and can be updated until Owner approval.</li><li>Approved payroll period is locked against further edits.</li><li>PF, ESI, Professional Tax and TDS are manual inputs; confirm legal applicability and amounts before saving.</li><li>Payment status remains Pending; bank transfer and payslip PDF release are separate future steps.</li></ul></section>
 </div>;
}

function AccountsWorkspace(){
 const [type,setType]=useState("Tax Invoice"),[number,setNumber]=useState("PNS/INV/2026-27/001"),[date,setDate]=useState(new Date().toISOString().slice(0,10)),[customer,setCustomer]=useState(""),[gstin,setGstin]=useState(""),[place,setPlace]=useState(""),[due,setDue]=useState(""),[gst,setGst]=useState("18"),[tds,setTds]=useState("0"),[tdsBase,setTdsBase]=useState("taxable"),[rows,setRows]=useState([{id:1,description:"Industrial Radiography Testing (RT)",qty:"1",rate:""}]),[received,setReceived]=useState("0"),[drafts,setDrafts]=useState([]),[notice,setNotice]=useState("");
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit"};
 const n=v=>Math.max(0,Number(v)||0), taxable=rows.reduce((s,r)=>s+n(r.qty)*n(r.rate),0), tax=taxable*n(gst)/100, total=taxable+tax, tdsAmount=(tdsBase==="total"?total:taxable)*n(tds)/100, receivedAmount=n(received), balance=total-tdsAmount-receivedAmount;
 const money=v=>"₹"+Number(v||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 const update=(id,key,value)=>setRows(p=>p.map(r=>r.id===id?{...r,[key]:value}:r));
 function addRow(){setRows(p=>[...p,{id:Date.now(),description:"",qty:"1",rate:""}]);}
 function save(){if(!customer.trim()||!number.trim()||!rows.length||rows.some(r=>!r.description.trim()||n(r.qty)<=0||n(r.rate)<=0)){setNotice("कृपया Invoice Number, Customer आणि प्रत्येक Item चे Description, Qty व Rate भरा.");return;}if(receivedAmount>total){setNotice("Received Amount Invoice Total पेक्षा जास्त असू शकत नाही.");return;}const d={id:Date.now(),type,number,date,customer,gstin,place,due,gst,tds,tdsBase,rows:rows.map(r=>({...r})),taxable,tax,total,tdsAmount,received:receivedAmount,balance};setDrafts(p=>[d,...p]);setNotice("Invoice Draft Register मध्ये जोडले आहे. अधिकृत Invoice जारी झालेले नाही.");}
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><h2 style={{margin:"0 0 5px"}}>Accounts & Invoice Workspace</h2><p className="muted" style={{margin:0}}>Quotation, Proforma Invoice आणि Tax Invoice साठी calculation preview.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:16}}>
    <label>Document Type<select style={field} value={type} onChange={e=>setType(e.target.value)}><option>Quotation</option><option>Proforma Invoice</option><option>Tax Invoice</option></select></label>
    <label>Document Number<input style={field} value={number} onChange={e=>setNumber(e.target.value)}/></label>
    <label>Document Date<input style={field} type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label>Due Date<input style={field} type="date" value={due} onChange={e=>setDue(e.target.value)}/></label>
    <label>Customer / Company<input style={field} value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Customer legal name"/></label>
    <label>Customer GSTIN<input style={field} value={gstin} onChange={e=>setGstin(e.target.value.toUpperCase())} maxLength={15} placeholder="15-character GSTIN"/></label>
    <label>Place of Supply / State<input style={field} value={place} onChange={e=>setPlace(e.target.value)} placeholder="Maharashtra"/></label>
    <label>GST Rate (%)<input style={field} type="number" min="0" max="100" step="0.01" value={gst} onChange={e=>setGst(e.target.value)}/></label>
    <label>TDS Rate (%) — manual<input style={field} type="number" min="0" max="100" step="0.01" value={tds} onChange={e=>setTds(e.target.value)}/></label>
    <label>TDS Calculation Base<select style={field} value={tdsBase} onChange={e=>setTdsBase(e.target.value)}><option value="taxable">Taxable Value</option><option value="total">Invoice Total</option></select></label>
    <label>Payment Received (₹)<input style={field} type="number" min="0" step="0.01" value={received} onChange={e=>setReceived(e.target.value)}/></label>
   </div>
  </section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h3 style={{margin:0}}>Service / Material Items</h3><button type="button" className="secondary" onClick={addRow}>+ Add Item</button></div>
   <div style={{overflowX:"auto",marginTop:12}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:680}}><thead><tr>{["Description","Qty","Rate (₹)","Amount",""].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td style={{padding:6}}><input style={field} value={r.description} onChange={e=>update(r.id,"description",e.target.value)}/></td><td style={{padding:6,width:90}}><input style={field} type="number" min="0" step="0.01" value={r.qty} onChange={e=>update(r.id,"qty",e.target.value)}/></td><td style={{padding:6,width:140}}><input style={field} type="number" min="0" step="0.01" value={r.rate} onChange={e=>update(r.id,"rate",e.target.value)}/></td><td style={{padding:9}}>{money(n(r.qty)*n(r.rate))}</td><td><button className="secondary" type="button" onClick={()=>setRows(p=>p.filter(x=>x.id!==r.id))} disabled={rows.length===1}>Remove</button></td></tr>)}</tbody></table></div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Invoice Summary</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>
   {[["Taxable Value",taxable],["GST",tax],["Invoice Total",total],["TDS (manual)",tdsAmount],["Received",receivedAmount],["Balance Receivable",balance]].map(([k,v])=><div className="stat" key={k}><small>{k}</small><b>{money(v)}</b></div>)}
  </div><p className="muted">GST shown as a single rate preview. Intra-state CGST/SGST split and inter-state IGST selection, HSN/SAC validation, GST rounding, reverse charge and e-invoice/e-way bill are not yet implemented.</p><button onClick={save}>Add to Draft Register</button>{notice&&<p role="status">{notice}</p>}</section>
  <section className="panel"><h3 style={{marginTop:0}}>Document & Payment Draft Register</h3><p className="muted">Temporary browser draft only. No invoice number is reserved and no document is legally issued.</p>
   {drafts.length===0?<p className="muted">अद्याप कोणताही Draft नाही.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:740}}><thead><tr>{["Type","Number","Date","Customer","Total","TDS","Received","Balance",""].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{drafts.map(d=><tr key={d.id}>{[d.type,d.number,d.date,d.customer,money(d.total),money(d.tdsAmount),money(d.received),money(d.balance)].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}<td><button className="secondary" onClick={()=>setDrafts(p=>p.filter(x=>x.id!==d.id))}>Remove</button></td></tr>)}</tbody></table></div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Pending Development & Controls</h3><ul className="muted"><li>Customer Master, GSTIN validation, address and credit terms.</li><li>Separate CGST/SGST and IGST based on place of supply.</li><li>Quotation-to-PI-to-Tax-Invoice conversion and sequential server-side numbering.</li><li>PDF print layout, approval, payment allocation, outstanding ageing and ledger.</li><li>TDS section/rate and taxable base require confirmation from accountant; current rate is manually entered and defaults to zero.</li><li>GST compliance and statutory invoice fields require validation before production use.</li></ul></section>
 </div>;
}


function RTJobWorkspace({client}){
 const [employees,setEmployees]=useState([]),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
 const [jobNo,setJobNo]=useState("PNS-RT-2026-00001"),[customer,setCustomer]=useState(""),[po,setPo]=useState(""),[poDate,setPoDate]=useState(""),[site,setSite]=useState(""),[address,setAddress]=useState(""),[drawing,setDrawing]=useState(""),[standard,setStandard]=useState(""),[priority,setPriority]=useState("Normal"),[planned,setPlanned]=useState(new Date().toISOString().slice(0,10)),[shift,setShift]=useState("Day"),[team,setTeam]=useState([]),[supervisor,setSupervisor]=useState(""),[vehicle,setVehicle]=useState(""),[status,setStatus]=useState("Open"),[seam,setSeam]=useState(""),[lSeam,setLSeam]=useState(""),[cSeam,setCSeam]=useState(""),[remarks,setRemarks]=useState("");
 const [films,setFilms]=useState([{id:1,exposureDate:new Date().toISOString().slice(0,10),filmType:"D7",filmSize:"4 x 10",qty:"",technique:"SWSI",reportNo:"",reshootQty:"0",reshootReason:""}]);
 const [drafts,setDrafts]=useState([]),[filter,setFilter]=useState("All");
 useEffect(()=>{let live=true;(async()=>{try{const {data,error}=await client.functions.invoke("erp-admin",{body:{action:"employee_list"}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");if(live){const list=(data.employees||[]).filter(x=>x.employment_status==="Active");setEmployees(list);}}catch(e){if(live)setNotice("कर्मचारी यादी मिळाली नाही: "+e.message);}finally{if(live)setLoading(false);}})();return()=>{live=false}},[client]);
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit",minWidth:0};
 const n=v=>Math.max(0,Number(v)||0), totalFilms=films.reduce((s,x)=>s+n(x.qty),0), totalReshoots=films.reduce((s,x)=>s+n(x.reshootQty),0);
 const updateFilm=(id,key,value)=>setFilms(p=>p.map(x=>x.id===id?{...x,[key]:value}:x));
 const money=v=>Number(v||0).toLocaleString("en-IN");
 function addFilm(){setFilms(p=>[...p,{id:Date.now(),exposureDate:planned,filmType:"D7",filmSize:"4 x 10",qty:"",technique:"SWSI",reportNo:"",reshootQty:"0",reshootReason:""}]);}
 function addTeam(id){setTeam(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id]);}
 function saveJob(){if(!customer.trim()||!site.trim()||!planned||!team.length||!films.length||films.some(x=>n(x.qty)<1)){setNotice("कृपया Customer, Site, Planned Date, किमान एक Team Member आणि प्रत्येक Film Entry ची Quantity भरा.");return;}if(supervisor&&!team.includes(supervisor)){setNotice("Supervisor निवडलेला असल्यास तो Team मध्ये असणे आवश्यक आहे.");return;}const record={id:Date.now(),jobNo,customer,po,poDate,site,address,drawing,standard,priority,planned,shift,team:[...team],supervisor,vehicle,status,seam,lSeam,cSeam,remarks,films:films.map(x=>({...x})),totalFilms,totalReshoots,createdAt:new Date().toISOString()};setDrafts(p=>[record,...p]);setJobNo("PNS-RT-2026-"+String(drafts.length+2).padStart(5,"0"));setNotice("RT Job Draft Register मध्ये जोडला आहे. Database मध्ये सेव्ह किंवा अधिकृतपणे जारी झालेला नाही.");}
 const statuses=["Open","Scheduled","In Progress","On Hold","Completed","Cancelled"];
 const filtered=drafts.filter(d=>filter==="All"||d.status===filter);
 const name=id=>employees.find(e=>e.employee_id===id)?.employee_name||id;
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>RT Job Management</h2><p className="muted" style={{margin:0}}>Daily RT job entry, planning, team allocation and film tracking.</p></div><span className="pill">Preview</span></div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:16}}>
    <label>Job Number (Draft Auto No.)<input style={field} value={jobNo} onChange={e=>setJobNo(e.target.value)}/></label>
    <label>Customer / Company<input style={field} value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Customer legal name"/></label>
    <label>PO Number<input style={field} value={po} onChange={e=>setPo(e.target.value)}/></label>
    <label>PO Date<input style={field} type="date" value={poDate} onChange={e=>setPoDate(e.target.value)}/></label>
    <label>Site / Plant Name<input style={field} value={site} onChange={e=>setSite(e.target.value)} placeholder="Plant / shop / project"/></label>
    <label>Site Address<input style={field} value={address} onChange={e=>setAddress(e.target.value)} placeholder="Full site address"/></label>
    <label>Drawing Number<input style={field} value={drawing} onChange={e=>setDrawing(e.target.value)}/></label>
    <label>Code / Standard<input style={field} value={standard} onChange={e=>setStandard(e.target.value)} placeholder="ASME Sec V / IBR / EN ISO..."/></label>
    <label>Priority<select style={field} value={priority} onChange={e=>setPriority(e.target.value)}>{["Low","Normal","High","Urgent"].map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Planned RT Date<input style={field} type="date" value={planned} onChange={e=>setPlanned(e.target.value)}/></label>
    <label>Shift<select style={field} value={shift} onChange={e=>setShift(e.target.value)}>{["Day","Night"].map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Job Status<select style={field} value={status} onChange={e=>setStatus(e.target.value)}>{statuses.map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Vehicle Number<input style={field} value={vehicle} onChange={e=>setVehicle(e.target.value)} placeholder="MH-..."/></label>
    <label>Seam / Joint Identification<input style={field} value={seam} onChange={e=>setSeam(e.target.value)} placeholder="L-seam / C-seam / joint no."/></label>
    <label>L-Seam Length<input style={field} value={lSeam} onChange={e=>setLSeam(e.target.value)} placeholder="Length with unit"/></label>
    <label>C-Seam OD<input style={field} value={cSeam} onChange={e=>setCSeam(e.target.value)} placeholder="Diameter with unit"/></label>
   </div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>RT Team Allocation</h3>{loading?<p>कर्मचारी यादी लोड होत आहे...</p>:employees.length===0?<p className="muted">Active employee उपलब्ध नाहीत.</p>:<><p className="muted">कामासाठी Team Members निवडा. Owner हा संपूर्ण ERP चा एकमेव login user राहील.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8}}>{employees.map(e=><label key={e.employee_id} style={{display:"flex",gap:8,alignItems:"center",padding:9,border:"1px solid var(--border,#ddd)",borderRadius:8}}><input type="checkbox" checked={team.includes(e.employee_id)} onChange={()=>addTeam(e.employee_id)}/><span>{e.employee_name}<small style={{display:"block",opacity:.65}}>{e.employee_id} · {e.designation||"—"}</small></span></label>)}</div><label style={{display:"block",marginTop:12}}>Supervisor<select style={field} value={supervisor} onChange={e=>setSupervisor(e.target.value)}><option value="">Not assigned</option>{team.map(id=><option key={id} value={id}>{name(id)}</option>)}</select></label></>}</section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h3 style={{margin:"0 0 4px"}}>Film & Exposure Plan</h3><p className="muted" style={{margin:0}}>Film type, size, technique, report and reshoot tracking.</p></div><button className="secondary" type="button" onClick={addFilm}>+ Add Film Entry</button></div>
   <div style={{display:"grid",gap:12,marginTop:12}}>{films.map((f,i)=><div key={f.id} style={{border:"1px solid var(--border,#ddd)",borderRadius:10,padding:12}}>
    <b>Film Entry {i+1}</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))",gap:10,marginTop:10}}>
     <label>Exposure Date<input style={field} type="date" value={f.exposureDate} onChange={e=>updateFilm(f.id,"exposureDate",e.target.value)}/></label>
     <label>Film Type<select style={field} value={f.filmType} onChange={e=>updateFilm(f.id,"filmType",e.target.value)}><option>D5</option><option>D7</option><option>Other</option></select></label>
     <label>Film Size<input style={field} value={f.filmSize} onChange={e=>updateFilm(f.id,"filmSize",e.target.value)} placeholder="e.g. 4 x 10"/></label>
     <label>Quantity<input style={field} type="number" min="1" step="1" value={f.qty} onChange={e=>updateFilm(f.id,"qty",e.target.value)}/></label>
     <label>Technique<select style={field} value={f.technique} onChange={e=>updateFilm(f.id,"technique",e.target.value)}>{["SWSI","DWSI","DWDI"].map(x=><option key={x}>{x}</option>)}</select></label>
     <label>RT Report Number<input style={field} value={f.reportNo} onChange={e=>updateFilm(f.id,"reportNo",e.target.value)}/></label>
     <label>Reshoot Quantity<input style={field} type="number" min="0" step="1" value={f.reshootQty} onChange={e=>updateFilm(f.id,"reshootQty",e.target.value)}/></label>
     <label>Reshoot Reason<input style={field} value={f.reshootReason} onChange={e=>updateFilm(f.id,"reshootReason",e.target.value)} placeholder="Low density / positioning..."/></label>
    </div>{films.length>1&&<button className="secondary" style={{marginTop:10}} type="button" onClick={()=>setFilms(p=>p.filter(x=>x.id!==f.id))}>Remove Film Entry</button>}</div>)}</div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginTop:12}}><div className="stat"><small>Planned Films</small><b>{money(totalFilms)}</b></div><div className="stat"><small>Reshoot Films</small><b>{money(totalReshoots)}</b></div><div className="stat"><small>Team Members</small><b>{team.length}</b></div></div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Job Notes / Identification</h3><label>Special Instructions, RT Scope, Repair Details, Photo Reference / Location<input style={field} value={remarks} onChange={e=>setRemarks(e.target.value)} placeholder="Add joint identification, repair details or photo reference/location"/></label><p className="muted">Repair / reshoot कामासाठी स्पष्ट फोटो आणि job identification जोडणे आवश्यक आहे. सध्याच्या Preview मध्ये फक्त photo reference/location text नोंदवता येते; actual photo upload अजून नाही.</p><button onClick={saveJob} disabled={loading}>Add RT Job Draft</button>{notice&&<p role="status">{notice}</p>}</section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h3 style={{margin:"0 0 4px"}}>RT Job Draft Register</h3><p className="muted" style={{margin:0}}>Temporary browser draft; refresh केल्यास नोंदी नष्ट होतील.</p></div><select style={{...field,width:"auto"}} value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option>{statuses.map(x=><option key={x}>{x}</option>)}</select></div>
   {filtered.length===0?<p className="muted">या Filter साठी RT Job Draft नाही.</p>:<div style={{display:"grid",gap:10,marginTop:12}}>{filtered.map(d=><article key={d.id} style={{border:"1px solid var(--border,#ddd)",borderRadius:10,padding:12}}><div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>{d.jobNo} · {d.customer}</b><span className="pill">{d.status}</span></div><p style={{margin:"6px 0"}}>{d.site} · {d.planned} · {d.priority} · {d.shift} Shift</p><small className="muted">PO: {d.po||"—"} · Drawing: {d.drawing||"—"} · Films: {d.totalFilms} · Reshoots: {d.totalReshoots}</small><p style={{margin:"7px 0 0"}}><small>Team: {d.team.map(name).join(", ")}</small></p><button className="secondary" style={{marginTop:9}} onClick={()=>setDrafts(p=>p.filter(x=>x.id!==d.id))}>Remove Draft</button></article>)}</div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Next Release Requirements</h3><ul className="muted"><li>Permanent RT job and film ledgers with owner-only server-side authorization and audit trail.</li><li>Real photo upload/storage for repair and reshoot identification.</li><li>Job edits, status history, team attendance and film issue/return reconciliation.</li><li>RT report/QC module integration, reshoot reason analysis and incentive/payroll linkage.</li><li>Customer and site master integration, PO tracking and job-to-invoice workflow.</li></ul></section>
 </div>;
}


function RTReportsWorkspace({client}){
 const [jobs,setJobs]=useState([]),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
 const [jobNo,setJobNo]=useState(""),[reportNo,setReportNo]=useState("PNS/RT/2026-27/001"),[reportDate,setReportDate]=useState(new Date().toISOString().slice(0,10));
 const [customer,setCustomer]=useState(""),[site,setSite]=useState(""),[drawing,setDrawing]=useState(""),[item,setItem]=useState(""),[joint,setJoint]=useState(""),[material,setMaterial]=useState(""),[thickness,setThickness]=useState(""),[diameter,setDiameter]=useState("");
 const [code,setCode]=useState("ASME Section V, Article 2"),[acceptance,setAcceptance]=useState("ASME Section VIII, Division 1"),[edition,setEdition]=useState(""),[technique,setTechnique]=useState("SWSI"),[source,setSource]=useState("Ir-192"),[activity,setActivity]=useState(""),[sfd,setSfd]=useState(""),[film,setFilm]=useState("D7"),[iqi,setIqi]=useState(""),[iqiPlacement,setIqiPlacement]=useState("Source Side"),[densityMin,setDensityMin]=useState(""),[densityMax,setDensityMax]=useState(""),[sensitivity,setSensitivity]=useState(""),[exposure,setExposure]=useState(""),[interpreter,setInterpreter]=useState(""),[level,setLevel]=useState("ASNT Level II");
 const [defect,setDefect]=useState(""),[location,setLocation]=useState(""),[length,setLength]=useState(""),[result,setResult]=useState("Pending Review"),[remarks,setRemarks]=useState("");
 const [films,setFilms]=useState([{id:1,filmId:"",density:"",quality:"Good",defect:"",location:"",result:"Pending Review"}]),[drafts,setDrafts]=useState([]);
 useEffect(()=>{let live=true;(async()=>{try{const {data,error}=await client.functions.invoke("erp-admin",{body:{action:"employee_list"}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");if(live)setJobs([]);}catch(e){if(live)setNotice("माहिती लोड करताना अडचण: "+e.message);}finally{if(live)setLoading(false);}})();return()=>{live=false}},[client]);
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit",minWidth:0};
 const n=v=>Number(v)||0, money=v=>Number(v||0).toLocaleString("en-IN");
 const updateFilm=(id,key,value)=>setFilms(p=>p.map(x=>x.id===id?{...x,[key]:value}:x));
 function addFilm(){setFilms(p=>[...p,{id:Date.now(),filmId:"",density:"",quality:"Good",defect:"",location:"",result:"Pending Review"}]);}
 function save(){if(!reportNo.trim()||!reportDate||!customer.trim()||!joint.trim()||!code.trim()||!acceptance.trim()||!films.length||!interpreter.trim()){setNotice("कृपया Report No., Date, Customer, Joint ID, Code, Acceptance Standard आणि Interpreter भरा.");return;}const d={id:Date.now(),jobNo,reportNo,reportDate,customer,site,drawing,item,joint,material,thickness,diameter,code,acceptance,edition,technique,source,activity,sfd,film,iqi,iqiPlacement,densityMin,densityMax,sensitivity,exposure,interpreter,level,defect,location,length,result,remarks,films:films.map(x=>({...x}))};setDrafts(p=>[d,...p]);setNotice("RT Report Draft तयार झाला. तपासणी/मंजुरी/अधिकृत रिपोर्ट जारी झालेला नाही.");}
 const label=(name,value,set,opts)=> <label>{name}{opts?<select style={field} value={value} onChange={e=>set(e.target.value)}>{opts.map(x=><option key={x}>{x}</option>)}</select>:<input style={field} value={value} onChange={e=>set(e.target.value)}/>}</label>;
 const numField=(name,value,set,step="0.01")=><label>{name}<input style={field} type="number" step={step} value={value} onChange={e=>set(e.target.value)}/></label>;
 const selectField=(name,value,set,opts)=><label>{name}<select style={field} value={value} onChange={e=>set(e.target.value)}>{opts.map(x=><option key={x}>{x}</option>)}</select></label>;
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><h2 style={{margin:"0 0 5px"}}>RT Report & Film Interpretation</h2><p className="muted" style={{margin:0}}>Radiographic testing report entry, film-wise observations and QC review preview.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:16}}>
    {label("RT Job Number",jobNo,setJobNo)}{label("Report Number",reportNo,setReportNo)}<label>Report Date<input style={field} type="date" value={reportDate} onChange={e=>setReportDate(e.target.value)}/></label>
    {label("Customer",customer,setCustomer)}{label("Site / Plant",site,setSite)}{label("Drawing Number",drawing,setDrawing)}{label("Component / Item",item,setItem)}{label("Weld / Joint Number",joint,setJoint)}{label("Material / Grade",material,setMaterial)}{numField("Thickness (mm)",thickness,setThickness)}{numField("Pipe OD (mm)",diameter,setDiameter)}
   </div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Code, Technique & Exposure Details</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
   {label("Examination Code",code,setCode)}{label("Acceptance Standard",acceptance,setAcceptance)}{label("Edition / Year",edition,setEdition)}
   {selectField("Technique",technique,setTechnique,["SWSI","DWSI","DWDI","Panoramic","Other"])}
   {selectField("Radiation Source",source,setSource,["Ir-192","Se-75","Co-60","X-ray","Other"])}
   {numField("Source Activity (Ci)",activity,setActivity)}{numField("SFD (mm)",sfd,setSfd)}
   {selectField("Film Type",film,setFilm,["D5","D7","D4","Other"])}
   {label("IQI Type / Size",iqi,setIqi)}{selectField("IQI Placement",iqiPlacement,setIqiPlacement,["Source Side","Film Side","As per approved procedure"])}
   {numField("Density Minimum",densityMin,setDensityMin)}{numField("Density Maximum",densityMax,setDensityMax)}{label("Sensitivity / Wire Visibility",sensitivity,setSensitivity)}{numField("Exposure Time (min)",exposure,setExposure)}
   {label("Interpreter Name",interpreter,setInterpreter)}{selectField("Qualification",level,setLevel,["ASNT Level II","ASNT Level III","Other / As authorized"])}
  </div><p className="muted">Code, acceptance criteria, IQI selection, density limits and sensitivity are entered as report data. The software does not automatically validate code compliance.</p></section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h3 style={{margin:"0 0 4px"}}>Film-wise Interpretation Register</h3><p className="muted" style={{margin:0}}>Enter each film's density, quality, indication and disposition.</p></div><button type="button" className="secondary" onClick={addFilm}>+ Add Film</button></div>
   <div style={{display:"grid",gap:12,marginTop:12}}>{films.map((f,i)=><div key={f.id} style={{border:"1px solid var(--border,#ddd)",borderRadius:10,padding:12}}><b>Film {i+1}</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))",gap:10,marginTop:10}}>
    <label>Film / Cassette ID<input style={field} value={f.filmId} onChange={e=>updateFilm(f.id,"filmId",e.target.value)}/></label>
    <label>Density<input style={field} type="number" step="0.01" value={f.density} onChange={e=>updateFilm(f.id,"density",e.target.value)}/></label>
    {selectField("Film Quality",f.quality,v=>updateFilm(f.id,"quality",v),["Good","Scratched","Fogged","Damaged","Low Density","High Density","Other"])}
    <label>Defect / Indication<input style={field} value={f.defect} onChange={e=>updateFilm(f.id,"defect",e.target.value)} placeholder="Porosity / Slag / Crack / None"/></label>
    <label>Location / Distance<input style={field} value={f.location} onChange={e=>updateFilm(f.id,"location",e.target.value)}/></label>
    {selectField("Disposition",f.result,v=>updateFilm(f.id,"result",v),["Pending Review","Accept","Reject","Repair / Reshoot","Not Interpretable"])}
   </div></div>)}</div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Overall Interpretation & QC Review</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
   {label("Primary Defect / Indication",defect,setDefect)}{label("Indication Location",location,setLocation)}{label("Indication Length (mm)",length,setLength)}
   {selectField("Overall Result",result,setResult,["Pending Review","Accept","Reject","Repair / Reshoot","Not Interpretable"])}
  </div><label style={{display:"block",marginTop:12}}>Remarks / QC Comments<textarea style={{...field,minHeight:90}} value={remarks} onChange={e=>setRemarks(e.target.value)}/></label><button style={{marginTop:14}} onClick={save} disabled={loading}>Add RT Report Draft</button>{notice&&<p role="status">{notice}</p>}</section>
  <section className="panel"><h3 style={{marginTop:0}}>RT Report Draft Register</h3><p className="muted">Temporary browser draft only. Not approved, signed or issued.</p>
   {drafts.length===0?<p className="muted">अद्याप RT Report Draft नाही.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:760}}><thead><tr>{["Report No.","Date","Customer","Joint","Technique","Films","Overall Result",""].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{drafts.map(d=><tr key={d.id}>{[d.reportNo,d.reportDate,d.customer,d.joint,d.technique,d.films.length,d.result].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}<td><button className="secondary" onClick={()=>setDrafts(p=>p.filter(x=>x.id!==d.id))}>Remove</button></td></tr>)}</tbody></table></div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Compliance & Release Notes</h3><ul className="muted"><li>Acceptance standard and edition must be specified by the approved project specification; no automatic pass/fail decision is made by this preview.</li><li>IQI selection, wire visibility, density range and technique compliance require qualified Level II review against the applicable code/procedure.</li><li>Permanent report numbering, PDF report, film image attachments, Level III/Owner review, electronic signature and audit history are pending.</li><li>Database persistence and RT Job linking are pending; no production data was changed.</li></ul></section>
 </div>;
}


function InventoryWorkspace({client}){
 const [employees,setEmployees]=useState([]),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
 const [name,setName]=useState(""),[code,setCode]=useState(""),[category,setCategory]=useState("RT Film"),[unit,setUnit]=useState("Packet"),[opening,setOpening]=useState("0"),[reorder,setReorder]=useState("0"),[location,setLocation]=useState("Main Store"),[expiry,setExpiry]=useState(""),[calibration,setCalibration]=useState(""),[serial,setSerial]=useState(""),[vendor,setVendor]=useState("");
 const [itemsData,setItemsData]=useState([]),[transactions,setTransactions]=useState([]),[filter,setFilter]=useState("All");
 const [txnItem,setTxnItem]=useState(""),[txnType,setTxnType]=useState("Issue"),[qty,setQty]=useState("1"),[person,setPerson]=useState(""),[jobRef,setJobRef]=useState(""),[txnDate,setTxnDate]=useState(new Date().toISOString().slice(0,10)),[txnNote,setTxnNote]=useState("");
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit",minWidth:0};
 const n=v=>Math.max(0,Number(v)||0), money=v=>Number(v||0).toLocaleString("en-IN");
 useEffect(()=>{let live=true;(async()=>{try{const {data,error}=await client.functions.invoke("erp-admin",{body:{action:"employee_list"}});if(error)throw error;if(!data?.success)throw new Error(data?.error||"Request failed");if(live)setEmployees((data.employees||[]).filter(x=>x.employment_status==="Active"));}catch(e){if(live)setNotice("Employee list: "+e.message);}finally{if(live)setLoading(false);}})();return()=>{live=false}},[client]);
 const stockOf=id=>transactions.filter(t=>t.itemId===id).reduce((s,t)=>s+(t.type==="Receipt"?t.qty:-t.qty),itemsData.find(x=>x.id===id)?.opening||0);
 const lowStock=itemsData.filter(x=>stockOf(x.id)<=x.reorder);
 const expiring=itemsData.filter(x=>x.expiry&&x.expiry<=new Date(Date.now()+30*86400000).toISOString().slice(0,10));
 const addItem=()=>{if(!name.trim()||!code.trim()){setNotice("Item Name आणि Item Code आवश्यक आहेत.");return;}if(itemsData.some(x=>x.code.toLowerCase()===code.trim().toLowerCase())){setNotice("हा Item Code आधीपासून वापरात आहे.");return;}const row={id:Date.now(),name:name.trim(),code:code.trim(),category,unit,opening:n(opening),reorder:n(reorder),location,expiry,calibration,serial,vendor};setItemsData(p=>[row,...p]);if(!txnItem)setTxnItem(String(row.id));setName("");setCode("");setOpening("0");setNotice("Item local Draft Stock Register मध्ये जोडला.");};
 const addTxn=()=>{const it=itemsData.find(x=>String(x.id)===txnItem),amount=n(qty);if(!it||amount<=0){setNotice("Item आणि योग्य Quantity निवडा.");return;}const current=stockOf(it.id);if(txnType==="Issue"&&amount>current){setNotice("उपलब्ध Stock पेक्षा जास्त Issue करता येणार नाही.");return;}if(txnType==="Issue"&&!person){setNotice("Issue साठी Employee निवडा.");return;}const t={id:Date.now(),itemId:it.id,itemName:it.name,itemCode:it.code,type:txnType,qty:amount,person,jobRef,txnDate,note:txnNote};setTransactions(p=>[t,...p]);setNotice(txnType+" entry Draft Register मध्ये जोडली.");setQty("1");setJobRef("");setTxnNote("");};
 const filtered=itemsData.filter(x=>filter==="All"||x.category===filter);
 const categories=["RT Film","Radiography Chemical","PPE","Survey Meter","TLD / Dosimeter","Calibration Equipment","Source / Radiation Safety Record","Other"];
 const dateStatus=d=>!d?"Not entered":d<new Date().toISOString().slice(0,10)?"Overdue":d<=new Date(Date.now()+30*86400000).toISOString().slice(0,10)?"Due soon":"Valid";
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><h2 style={{margin:"0 0 5px"}}>Inventory & Equipment Management</h2><p className="muted" style={{margin:0}}>RT consumables, PPE, monitoring devices, equipment and calibration due-date preview.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginTop:14}}><div className="stat"><small>Stock Items</small><b>{itemsData.length}</b></div><div className="stat"><small>Low Stock Items</small><b>{lowStock.length}</b></div><div className="stat"><small>Calibration Due Soon</small><b>{itemsData.filter(x=>x.calibration&&dateStatus(x.calibration)==="Due soon").length}</b></div><div className="stat"><small>Expiry Due Soon</small><b>{expiring.length}</b></div></div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Add Inventory / Equipment Item</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(185px,1fr))",gap:12}}>
   <label>Item Name<input style={field} value={name} onChange={e=>setName(e.target.value)} placeholder="Film / PPE / Survey meter"/></label>
   <label>Item Code<input style={field} value={code} onChange={e=>setCode(e.target.value)} placeholder="PNS-STK-001"/></label>
   <label>Category<select style={field} value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Unit<select style={field} value={unit} onChange={e=>setUnit(e.target.value)}>{["Nos","Packet","Box","Bottle","Litre","Kg","Set","Month"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Opening Stock<input style={field} type="number" min="0" step="0.01" value={opening} onChange={e=>setOpening(e.target.value)}/></label>
   <label>Reorder Level<input style={field} type="number" min="0" step="0.01" value={reorder} onChange={e=>setReorder(e.target.value)}/></label>
   <label>Store / Location<input style={field} value={location} onChange={e=>setLocation(e.target.value)}/></label>
   <label>Expiry / Valid Until<input style={field} type="date" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label>
   <label>Calibration Due Date<input style={field} type="date" value={calibration} onChange={e=>setCalibration(e.target.value)}/></label>
   <label>Serial / Asset Number<input style={field} value={serial} onChange={e=>setSerial(e.target.value)}/></label>
   <label>Supplier / Calibration Agency<input style={field} value={vendor} onChange={e=>setVendor(e.target.value)}/></label>
  </div><button style={{marginTop:14}} onClick={addItem}>Add Item to Draft Stock Register</button></section>
  <section className="panel"><h3 style={{marginTop:0}}>Stock Receipt / Issue</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
   <label>Inventory Item<select style={field} value={txnItem} onChange={e=>setTxnItem(e.target.value)}><option value="">Select Item</option>{itemsData.map(x=><option key={x.id} value={x.id}>{x.code} — {x.name}</option>)}</select></label>
   <label>Transaction Type<select style={field} value={txnType} onChange={e=>setTxnType(e.target.value)}><option>Receipt</option><option>Issue</option></select></label>
   <label>Quantity<input style={field} type="number" min="0.01" step="0.01" value={qty} onChange={e=>setQty(e.target.value)}/></label>
   <label>Transaction Date<input style={field} type="date" value={txnDate} onChange={e=>setTxnDate(e.target.value)}/></label>
   <label>Issued To Employee<select style={field} value={person} onChange={e=>setPerson(e.target.value)}><option value="">Select Employee</option>{employees.map(x=><option key={x.employee_id} value={x.employee_id}>{x.employee_name}</option>)}</select></label>
   <label>RT Job / Reference<input style={field} value={jobRef} onChange={e=>setJobRef(e.target.value)}/></label>
   <label>Remarks<input style={field} value={txnNote} onChange={e=>setTxnNote(e.target.value)}/></label>
  </div><button style={{marginTop:14}} onClick={addTxn} disabled={!itemsData.length}>Add Stock Transaction Draft</button><p className="muted">सध्याचे Receipt / Issue / Adjustment हे फक्त Draft व्यवहार आहेत; कोणताही प्रत्यक्ष stock movement नोंदवलेला नाही.</p></section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h3 style={{margin:0}}>Stock Register</h3><select style={{...field,width:"auto"}} value={filter} onChange={e=>setFilter(e.target.value)}>{["All",...categories].map(x=><option key={x}>{x}</option>)}</select></div>
   {filtered.length===0?<p className="muted">अद्याप Item नोंदवलेला नाही.</p>:<div style={{overflowX:"auto",marginTop:12}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:850}}><thead><tr>{["Item Code","Item","Category","Unit","Available","Reorder","Expiry","Calibration",""].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{filtered.map(x=><tr key={x.id}>{[x.code,x.name,x.category,x.unit,money(stockOf(x.id)),money(x.reorder),x.expiry||"—",x.calibration||"—"].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}<td><button className="secondary" onClick={()=>setItemsData(p=>p.filter(y=>y.id!==x.id))}>Remove</button></td></tr>)}</tbody></table></div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Calibration & Validity Watch</h3><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:550}}><thead><tr>{["Equipment / Item","Serial No.","Calibration Due","Status","Supplier"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{itemsData.filter(x=>x.calibration||x.category==="Survey Meter"||x.category==="Calibration Equipment").map(x=><tr key={x.id}>{[x.name,x.serial||"—",x.calibration||"Not entered",dateStatus(x.calibration),x.vendor||"—"].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}</tr>)}</tbody></table></div><p className="muted">Radiation source, TLD and survey meter records are administrative traceability fields only. This module does not authorize source handling, exposure, transport or regulatory activity.</p></section>
  <section className="panel"><h3 style={{marginTop:0}}>Stock Transaction Draft Register</h3>{transactions.length===0?<p className="muted">अद्याप Transaction नाही.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:680}}><thead><tr>{["Date","Item","Type","Qty","Employee","Job Ref","Remarks"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{transactions.map(t=><tr key={t.id}>{[t.txnDate,t.itemName,t.type,t.qty,t.person||"—",t.jobRef||"—",t.note||"—"].map((v,i)=><td key={i} style={{padding:9,borderBottom:"1px solid var(--border,#eee)"}}>{v}</td>)}</tr>)}</tbody></table></div>}<p className="muted">Drafts browser memory मध्ये आहेत; refresh केल्यास नष्ट होतील.</p></section>
  <section className="panel"><h3 style={{marginTop:0}}>Next Release Requirements</h3><ul className="muted"><li>Permanent item, lot/batch, receipt, issue, return and adjustment ledgers with audit trail.</li><li>Job-wise film issue and unused film return reconciliation; chemical batch/expiry tracking.</li><li>Equipment register with calibration certificates, due reminders and out-of-service controls.</li><li>TLD issue/return and dose report attachment tracking; survey meter calibration status.</li><li>Role/owner approval, stock valuation, supplier purchase records and physical stock reconciliation.</li><li>Secure file uploads and retention controls for calibration and compliance records.</li></ul></section>
 </div>;
}


function CustomersWorkspace(){
 const [name,setName]=useState(""),[code,setCode]=useState(""),[gstin,setGstin]=useState(""),[pan,setPan]=useState(""),[contact,setContact]=useState(""),[mobile,setMobile]=useState(""),[email,setEmail]=useState(""),[billing,setBilling]=useState(""),[state,setState]=useState("Maharashtra"),[terms,setTerms]=useState("30"),[status,setStatus]=useState("Active"),[notes,setNotes]=useState("");
 const [siteName,setSiteName]=useState(""),[siteAddress,setSiteAddress]=useState(""),[siteContact,setSiteContact]=useState(""),[siteMobile,setSiteMobile]=useState(""),[siteNotes,setSiteNotes]=useState("");
 const [customers,setCustomers]=useState([]),[sites,setSites]=useState([]),[selected,setSelected]=useState(""),[filter,setFilter]=useState("All"),[query,setQuery]=useState(""),[notice,setNotice]=useState("");
 const field={padding:"10px 12px",border:"1px solid var(--border,#d8dee8)",borderRadius:9,width:"100%",font:"inherit",background:"var(--surface,#fff)",color:"inherit",minWidth:0};
 const chosen=customers.find(c=>String(c.id)===selected), customerSites=sites.filter(s=>String(s.customerId)===selected);
 function addCustomer(){if(!name.trim()||!code.trim()){setNotice("Customer Name आणि Customer Code आवश्यक आहेत.");return;}if(customers.some(c=>c.code.toLowerCase()===code.trim().toLowerCase())){setNotice("Customer Code आधीपासून आहे.");return;}if(gstin.trim()&&!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin.trim().toUpperCase())){setNotice("GSTIN format तपासा.");return;}const c={id:Date.now(),name:name.trim(),code:code.trim(),gstin:gstin.trim().toUpperCase(),pan:pan.trim().toUpperCase(),contact,mobile,email,billing,state,terms,status,notes};setCustomers(p=>[c,...p]);setSelected(String(c.id));setName("");setCode("");setGstin("");setPan("");setContact("");setMobile("");setEmail("");setBilling("");setNotes("");setNotice("Customer local Draft Master मध्ये जोडला.");}
 function addSite(){if(!chosen||!siteName.trim()||!siteAddress.trim()){setNotice("Customer निवडा. Site Name आणि Site Address आवश्यक आहेत.");return;}const s={id:Date.now(),customerId:chosen.id,name:siteName.trim(),address:siteAddress.trim(),contact:siteContact,mobile:siteMobile,notes:siteNotes};setSites(p=>[s,...p]);setSiteName("");setSiteAddress("");setSiteContact("");setSiteMobile("");setSiteNotes("");setNotice("Site Draft Master मध्ये जोडली.");}
 const filtered=customers.filter(c=>(filter==="All"||c.status===filter)&&[c.name,c.code,c.gstin,c.contact,c.mobile].join(" ").toLowerCase().includes(query.toLowerCase()));
 const fieldInput=(label,value,set,type="text",placeholder="")=><label>{label}<input style={field} type={type} value={value} onChange={e=>set(e.target.value)} placeholder={placeholder}/></label>;
 return <div style={{display:"grid",gap:16}}>
  <section className="panel"><h2 style={{margin:"0 0 5px"}}>Customers & Sites Master</h2><p className="muted" style={{margin:0}}>Customer billing identity, GSTIN, contacts, credit terms and multiple project/site addresses.</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginTop:14}}><div className="stat"><small>Customers</small><b>{customers.length}</b></div><div className="stat"><small>Sites / Plants</small><b>{sites.length}</b></div><div className="stat"><small>Active Customers</small><b>{customers.filter(c=>c.status==="Active").length}</b></div></div>
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Add Customer</h3><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
   {fieldInput("Customer Legal Name",name,setName,"text","Company name")}
   {fieldInput("Customer Code",code,setCode,"text","CUS-0001")}
   {fieldInput("GSTIN",gstin,setGstin,"text","15-character GSTIN")}
   {fieldInput("PAN (optional)",pan,setPan,"text","PAN")}
   {fieldInput("Contact Person",contact,setContact)}
   {fieldInput("Mobile Number",mobile,setMobile,"tel")}
   {fieldInput("Email",email,setEmail,"email")}
   <label>State<select style={field} value={state} onChange={e=>setState(e.target.value)}>{["Maharashtra","Gujarat","Karnataka","Tamil Nadu","Telangana","Madhya Pradesh","Rajasthan","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Credit Period (Days)<input style={field} type="number" min="0" step="1" value={terms} onChange={e=>setTerms(e.target.value)}/></label>
   <label>Customer Status<select style={field} value={status} onChange={e=>setStatus(e.target.value)}><option>Active</option><option>Inactive</option><option>On Hold</option></select></label>
   <label style={{gridColumn:"1/-1"}}>Billing Address<textarea style={{...field,minHeight:65}} value={billing} onChange={e=>setBilling(e.target.value)}/></label>
   <label style={{gridColumn:"1/-1"}}>Notes<textarea style={{...field,minHeight:60}} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
  </div><button style={{marginTop:14}} onClick={addCustomer}>Add Customer Draft</button></section>
  <section className="panel"><h3 style={{marginTop:0}}>Add Customer Site / Plant</h3><label>Customer<select style={field} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select Customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select></label>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:12}}>
    {fieldInput("Site / Plant Name",siteName,setSiteName)}{fieldInput("Site Contact Person",siteContact,setSiteContact)}{fieldInput("Site Mobile",siteMobile,setSiteMobile,"tel")}
    <label style={{gridColumn:"1/-1"}}>Full Site Address<textarea style={{...field,minHeight:65}} value={siteAddress} onChange={e=>setSiteAddress(e.target.value)}/></label>
    <label style={{gridColumn:"1/-1"}}>Site Notes<textarea style={{...field,minHeight:55}} value={siteNotes} onChange={e=>setSiteNotes(e.target.value)}/></label>
   </div><button style={{marginTop:12}} onClick={addSite} disabled={!chosen}>Add Site Draft</button>
   {chosen&&<div style={{marginTop:14}}><b>{chosen.name} — Sites ({customerSites.length})</b>{customerSites.length===0?<p className="muted">या Customer साठी Site नोंदलेली नाही.</p>:customerSites.map(s=><div key={s.id} style={{border:"1px solid var(--border,#ddd)",borderRadius:8,padding:10,marginTop:8}}><b>{s.name}</b><p style={{margin:"4px 0"}}>{s.address}</p><small className="muted">{s.contact} · {s.mobile}</small></div>)}</div>}
  </section>
  <section className="panel"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h3 style={{margin:0}}>Customer Draft Register</h3><select style={{...field,width:"auto"}} value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Active</option><option>Inactive</option><option>On Hold</option></select></div>
   <input style={{...field,marginTop:12}} placeholder="Search customer / code / GSTIN / contact" value={query} onChange={e=>setQuery(e.target.value)}/>
   {filtered.length===0?<p className="muted">Customer Draft नाही.</p>:<div style={{display:"grid",gap:9,marginTop:12}}>{filtered.map(c=><article key={c.id} style={{border:"1px solid var(--border,#ddd)",borderRadius:9,padding:12}}><div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><b>{c.name} ({c.code})</b><span className="pill">{c.status}</span></div><small className="muted">GSTIN: {c.gstin||"—"} · Contact: {c.contact||"—"} · {c.mobile||"—"} · Credit: {c.terms} days</small><p style={{margin:"5px 0"}}>{c.billing||"Billing address not entered"}</p><button className="secondary" onClick={()=>setSelected(String(c.id))}>Select Customer / View Sites</button><button className="secondary" style={{marginLeft:8}} onClick={()=>{setCustomers(p=>p.filter(x=>x.id!==c.id));setSites(p=>p.filter(x=>x.customerId!==c.id));if(selected===String(c.id))setSelected("");}}>Remove Draft</button></article>)}</div>}
  </section>
  <section className="panel"><h3 style={{marginTop:0}}>Release Requirements</h3><ul className="muted"><li>Permanent customer/site master with owner-only server authorization, duplicate controls and audit history.</li><li>Multiple GST registrations, billing/shipping addresses, contacts and credit-limit workflow.</li><li>Customer/site linkage to RT jobs, quotations, invoices, payment ledger and outstanding ageing.</li><li>Document attachments, PO history and change tracking.</li></ul><p className="muted">सर्व माहिती सध्या browser Draft मध्ये आहे. Refresh केल्यास Draft नष्ट होतील. Production Database मध्ये कोणताही बदल नाही.</p></section>
  {notice&&<section className="panel"><p role="status">{notice}</p></section>}
 </div>;
}

export default function App(){
 const [active,setActive]=useState("dashboard"),[session,setSession]=useState(null),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[search,setSearch]=useState(""),[menu,setMenu]=useState(false);
 useEffect(()=>{if(!supabase)return;let alive=true;supabase.auth.getSession().then(({data})=>{if(alive)setSession(data.session)});const {data}=supabase.auth.onAuthStateChange((_e,s)=>setSession(s));return()=>{alive=false;data.subscription.unsubscribe()}},[]);
 const current=items.find(x=>x[0]===active)||items[0], groups=["Overview","People","Operations","Finance","Administration"];
 async function signIn(e){e.preventDefault();if(!supabase){setMessage("Supabase configuration missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.");return}setBusy(true);setMessage("");const {error}=await supabase.auth.signInWithPassword({email,password});setBusy(false);if(error)setMessage(error.message)}
 async function signOut(){if(supabase)await supabase.auth.signOut();setSession(null)}
 if(!session)return <main className="login"><section className="login-card"><div className="logo"><Factory/></div><p className="eyebrow">PUNE NDT SERVICES</p><h1>Management System</h1><p className="muted">Secure owner access to business operations.</p><form onSubmit={signIn}><label>Owner email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="Email address"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Password"/></label><button disabled={busy}>{busy?"Signing in...":"Sign in"}</button></form>{message&&<p className="error">{message}</p>}<small className="secure"><ShieldCheck size={14}/> Owner login · Secure connection</small></section></main>;
 return <div className="shell">
 {menu&&<button className="scrim" onClick={()=>setMenu(false)} aria-label="Close navigation"/>}
 <aside className={menu?"sidebar open":"sidebar"}><div className="brand"><div className="logo"><Factory/></div><div><b>PUNE NDT</b><small>SERVICES · ERP</small></div><button className="close" onClick={()=>setMenu(false)}><X/></button></div><div className="workspace"><i/> Company Workspace</div><nav>{groups.map(g=><section key={g}><p>{g}</p>{items.filter(x=>x[2]===g&&x[1].toLowerCase().includes(search.toLowerCase())).map(x=>{const Icon=x[3];return <button key={x[0]} className={active===x[0]?"nav active":"nav"} onClick={()=>{setActive(x[0]);setMenu(false)}}><Icon size={17}/>{x[1]}{x[0]==="leave"&&<i className="dot"/>}</button>})}</section>)}</nav><div className="side-foot"><ShieldCheck size={16}/> Owner workspace<button className="nav" onClick={signOut}><LogOut size={17}/> Sign out</button></div></aside>
 <main className="main"><header><button className="hamb" onClick={()=>setMenu(true)}><Menu/></button><div className="breadcrumb">Pune NDT Services <span>/</span> {current[1]}</div><div className="search"><Search size={16}/><input placeholder="Filter modules" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="avatar">GB</div></header>
 <div className="content"><div className="page-head"><div><p className="eyebrow">COMPANY OVERVIEW</p><h1>{current[1]}</h1><p className="muted">{active==="dashboard"?"Your business operations at a glance.":"Module workspace and implementation status."}</p></div><span className={current[4]==="Active"||current[4]==="Existing module"?"pill ready":"pill"}>{current[4]}</span></div>
 {active==="dashboard"?<><section className="hero"><p>WELCOME TO YOUR WORKSPACE</p><h2>One system. Every operation.</h2><span>Manage people, projects, radiography work and business finance from one place.</span><div className="hero-icon"><Gauge size={48}/></div></section><section className="stats"><Stat title="Employees" value="15" sub="Current employee master" Icon={Users}/><Stat title="Leave requests" value="—" sub="Live connection in next step" Icon={ClipboardCheck}/><Stat title="RT jobs" value="—" sub="Operations module planned" Icon={Factory}/><Stat title="Pending invoices" value="—" sub="Accounts module planned" Icon={FileText}/></section><section className="columns"><article className="panel"><h3>ERP Modules</h3><p className="muted">Implementation status</p>{items.slice(1,9).map(x=>{const Icon=x[3];return <button className="module" key={x[0]} onClick={()=>setActive(x[0])}><span><Icon size={17}/></span><b>{x[1]}<small>{x[2]}</small></b><em className={x[4]==="Existing module"?"done":""}>{x[4]}</em></button>})}</article><article className="panel"><h3>Development priorities</h3><p className="muted">Recommended implementation order</p><ol className="priorities"><li><b>HR & Employee Master</b><small>Employee records, roles and documents</small></li><li><b>Attendance & Leave</b><small>Shifts, overtime and leave balance</small></li><li><b>Incentives & Payroll</b><small>Rules, salary and payslips</small></li><li><b>RT Operations & Reports</b><small>Jobs, film tracking, QC and reporting</small></li></ol></article></section></>:active==="hr"?<EmployeeMaster client={supabase}/>:active==="attendance"?<AttendanceWorkspace client={supabase}/>:active==="incentives"?<IncentiveWorkspace client={supabase}/>:active==="payroll"?<PayrollWorkspace client={supabase}/>:active==="finance"?<AccountsWorkspace/>:active==="rtjobs"?<RTJobWorkspace client={supabase}/>:active==="reports"?<RTReportsWorkspace client={supabase}/>:active==="inventory"?<InventoryWorkspace client={supabase}/>:active==="customers"?<CustomersWorkspace/>:active==="settings"?<SettingsWorkspace/>:<section className="panel placeholder"><div className="placeholder-icon"><ClipboardList/></div><h2>{current[1]}</h2><p>This module is included in the ERP build plan. Its screens, database tables, permissions and workflows will be implemented and tested in the development branch before production release.</p><div><span>Module status</span><b>{current[4]}</b></div><div><span>Environment</span><b>Development branch only</b></div></section>}
 <footer>© {new Date().getFullYear()} Pune NDT Services <span>ERP V2 · Development build</span></footer></div></main></div>
}