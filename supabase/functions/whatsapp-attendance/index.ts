import { createClient } from "npm:@supabase/supabase-js@2";

const APP_SECRET=Deno.env.get("META_APP_SECRET") ?? "";
const VERIFY_TOKEN=Deno.env.get("WHATSAPP_VERIFY_TOKEN") ?? "";
const SUPABASE_URL=Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY=Deno.env.get("PNS_SERVICE_ROLE_KEY") ?? "";
const WA_TOKEN=Deno.env.get("WHATSAPP_ACCESS_TOKEN") ?? "";
const PHONE_ID=Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
const OFFICE_LAT=Number(Deno.env.get("PNS_OFFICE_LAT"));
const OFFICE_LNG=Number(Deno.env.get("PNS_OFFICE_LNG"));
const RADIUS=Number(Deno.env.get("PNS_GEOFENCE_RADIUS_M") ?? "100");
const TZ="Asia/Kolkata";
const json=(x:unknown,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{"Content-Type":"application/json"}});
const digits=(s:string)=>s.replace(/\D/g,"");
const phoneKey=(s:string)=>{const d=digits(s);return d.length>=10?d.slice(-10):d;};

async function signatureOk(body:string,sig:string){
 if(!APP_SECRET||!sig.startsWith("sha256="))return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(APP_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body));
 const expected="sha256="+Array.from(new Uint8Array(mac)).map(b=>b.toString(16).padStart(2,"0")).join("");
 if(sig.length!==expected.length)return false;
 let diff=0;for(let i=0;i<sig.length;i++)diff|=sig.charCodeAt(i)^expected.charCodeAt(i);
 return diff===0;
}
function localParts(d=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d);
 return Object.fromEntries(parts.map(p=>[p.type,p.value]));
}
function shiftContext(){
 const p=localParts();const today=p.year+"-"+p.month+"-"+p.day;const h=Number(p.hour);
 if(h>=9&&h<21)return {shift:"DAY",workDate:today,allowed:true};
 if(h>=21)return {shift:"NIGHT",workDate:today,allowed:true};
 if(h<9){const x=new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)-1));return {shift:"NIGHT",workDate:x.toISOString().slice(0,10),allowed:true};}
 return {shift:"",workDate:today,allowed:false};
}
function distanceM(a:number,b:number,c:number,d:number){
 const rad=(x:number)=>x*Math.PI/180,R=6371000;
 const x=rad(c-a),y=rad(d-b),q=Math.sin(x/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(y/2)**2;
 return Math.round(2*R*Math.asin(Math.sqrt(q)));
}
async function send(to:string,body:string){
 if(!WA_TOKEN||!PHONE_ID)return;
 await fetch("https://graph.facebook.com/v27.0/"+PHONE_ID+"/messages",{method:"POST",headers:{"Authorization":"Bearer "+WA_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",to,type:"text",text:{preview_url:false,body}})});
}
const prompt=(s:string)=>"PUNE NDT SERVICES\n"+s;
Deno.serve(async(req:Request)=>{
 if(req.method==="GET"){const u=new URL(req.url);if(u.searchParams.get("hub.mode")==="subscribe"&&VERIFY_TOKEN&&u.searchParams.get("hub.verify_token")===VERIFY_TOKEN)return new Response(u.searchParams.get("hub.challenge")??"",{status:200});return new Response("Verification failed",{status:403});}
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const raw=await req.text();if(!(await signatureOk(raw,req.headers.get("x-hub-signature-256")??"")))return json({error:"Invalid signature"},401);
 if(!SUPABASE_URL||!SERVICE_KEY||!WA_TOKEN||!PHONE_ID||!Number.isFinite(OFFICE_LAT)||!Number.isFinite(OFFICE_LNG)||!Number.isFinite(RADIUS)||RADIUS<=0)return json({error:"Attendance webhook environment is incomplete"},500);
 try{
  const payload=JSON.parse(raw);const db=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const messages=(payload.entry??[]).flatMap((e:any)=>e.changes??[]).flatMap((c:any)=>c.value?.messages??[]);
  for(const m of messages){
   if(!m.from||!m.id)continue;
   const sender=phoneKey(String(m.from));if(sender.length!==10)continue;
   const {data:emps,error:empErr}=await db.from("employees").select("employee_id,employee_name,mobile_number,weekly_off,employment_status");
   if(empErr)continue;
   const matches=(emps??[]).filter(e=>phoneKey(String(e.mobile_number??""))===sender&&e.employment_status==="Active");
   if(matches.length!==1){await send(m.from,prompt(matches.length?"Your registered mobile number is ambiguous. Contact Owner.":"Number not registered. Contact Pune NDT Services Owner."));continue;}
   const emp=matches[0];
   const {data:session}=await db.from("whatsapp_attendance_sessions").select("*").eq("phone_number",sender).maybeSingle();
   const ctx=shiftContext();
   if(m.type==="text"){
    const input=String(m.text?.body??"").trim();
    if(input==="1"){
     if(!ctx.allowed){await send(m.from,prompt("Attendance is accepted only in the configured shift window: Day 09:00–21:00, Night 21:00–09:00."));continue;}
     await db.from("whatsapp_attendance_sessions").upsert({phone_number:sender,employee_id:emp.employee_id,state:"in_waiting_location",team_films:null,personal_films:null,shift_code:ctx.shift,work_date:ctx.workDate,updated_at:new Date().toISOString()});
     await send(m.from,prompt("IN request received for "+emp.employee_name+". Please share your current WhatsApp location. GPS must be enabled. Attendance is accepted within "+RADIUS+" metres of office."));
     continue;
    }
    if(input==="2"){
     if(!ctx.allowed){await send(m.from,prompt("OUT is accepted only in Day 09:00–21:00 or Night 21:00–09:00 shift."));continue;}
     await db.from("whatsapp_attendance_sessions").upsert({phone_number:sender,employee_id:emp.employee_id,state:"out_waiting_team_films",team_films:null,personal_films:null,shift_code:ctx.shift,work_date:ctx.workDate,updated_at:new Date().toISOString()});
     await send(m.from,prompt("Enter Total Expo. Team (integer). If not applicable, send 0."));
     continue;
    }
    if(session?.state==="out_waiting_team_films"||session?.state==="out_waiting_personal_films"){
     if(!/^\d{1,6}$/.test(input)){await send(m.from,prompt("Please enter a whole number (0 or more)."));continue;}
     const n=Number(input);if(n>100000){await send(m.from,prompt("Value too high. Contact Owner."));continue;}
     if(session.state==="out_waiting_team_films"){
      await db.from("whatsapp_attendance_sessions").update({state:"out_waiting_personal_films",team_films:n,updated_at:new Date().toISOString()}).eq("phone_number",sender);
      await send(m.from,prompt("Enter Total Expo. Personal (integer). If not applicable, send 0."));
     }else{
      await db.from("whatsapp_attendance_sessions").update({state:"out_waiting_location",personal_films:n,updated_at:new Date().toISOString()}).eq("phone_number",sender);
      await send(m.from,prompt("Now share your current WhatsApp location to complete OUT."));
     }continue;
    }
    await send(m.from,prompt("Attendance Menu\n1 - IN\n2 - OUT\n3 - LEAVE\nPlease send 1 or 2. Leave flow is handled by the existing leave service."));
    continue;
   }
   if(m.type==="location"){
    if(!session||!["in_waiting_location","out_waiting_location"].includes(session.state)){await send(m.from,prompt("No pending IN/OUT request. Send 1 for IN or 2 for OUT."));continue;}
    const lat=Number(m.location?.latitude),lng=Number(m.location?.longitude);
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat>90||lng < -180||lng>180){await send(m.from,prompt("Invalid GPS location. Please share WhatsApp current location again."));continue;}
    const dist=distanceM(OFFICE_LAT,OFFICE_LNG,lat,lng);
    if(dist>RADIUS){await send(m.from,prompt("Attendance blocked: you are "+dist+" metres from office. Allowed radius: "+RADIUS+" metres."));continue;}
    const fresh={allowed:true,shift:session.shift_code,workDate:session.work_date};if(!fresh.shift||!fresh.workDate){await send(m.from,prompt("Attendance session expired. Please start again or contact Owner."));continue;}
    if(session.state==="in_waiting_location"){
     const {error}=await db.from("attendance_records").insert({employee_id:emp.employee_id,work_date:fresh.workDate,shift_code:fresh.shift,in_at:new Date().toISOString(),in_lat:lat,in_lng:lng,in_distance_m:dist,status:"present",source:"whatsapp"});
     if(error){await send(m.from,prompt(error.code==="23505"?"IN already recorded for this shift. Contact Owner if correction is needed.":"Unable to save IN. Contact Owner."));continue;}
     await db.from("whatsapp_attendance_sessions").update({state:"idle",updated_at:new Date().toISOString()}).eq("phone_number",sender);
     await send(m.from,prompt("IN recorded successfully. "+emp.employee_name+" | "+fresh.workDate+" | "+fresh.shift+" | Distance "+dist+" m."));
    }else{
     const team=Number(session.team_films??0);
     const {data:row,error}=await db.from("attendance_records").update({out_at:new Date().toISOString(),out_lat:lat,out_lng:lng,out_distance_m:dist,total_expo_team:team,total_expo_personal:Number(session.personal_films??0),updated_at:new Date().toISOString()}).eq("employee_id",emp.employee_id).eq("work_date",session.work_date).eq("shift_code",session.shift_code).is("out_at",null).select("id").maybeSingle();
     if(error||!row){await send(m.from,prompt("OUT not saved. Matching IN was not found or OUT is already recorded. Contact Owner."));continue;}
     await db.from("whatsapp_attendance_sessions").update({state:"idle",team_films:null,updated_at:new Date().toISOString()}).eq("phone_number",sender);
     await send(m.from,prompt("OUT recorded successfully. Team Expo: "+team+" | Personal Expo: "+Number(session.personal_films??0)+" | Distance "+dist+" m."));
    }continue;
   }
  }
  return json({received:true});
 }catch(e){console.error("attendance webhook error",e);return json({error:"Webhook processing failed"},500);}
});
