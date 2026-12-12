import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-pns-automation-secret","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const dateOnly=(d:Date)=>d.toISOString().slice(0,10);
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"POST required"},405);
 const secret=Deno.env.get("PNS_AUTOMATION_SECRET");
 if(!secret||req.headers.get("x-pns-automation-secret")!==secret)return reply({error:"Unauthorized"},401);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("PNS_SERVICE_ROLE_KEY");
 const token=Deno.env.get("WHATSAPP_ACCESS_TOKEN"),phoneId=Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
 const ownerPhone=Deno.env.get("PNS_OWNER_WHATSAPP")?.replace(/\\D/g,"");
 const template=Deno.env.get("PNS_VEHICLE_EXPIRY_TEMPLATE");
 const language=Deno.env.get("PNS_WHATSAPP_TEMPLATE_LANGUAGE")||"en";
 if(!url||!key||!token||!phoneId||!ownerPhone||!template)return reply({error:"Missing required automation or WhatsApp configuration"},500);
 const db=createClient(url,key,{auth:{persistSession:false}});
 const today=new Date(),end=new Date(today.getTime()+30*86400000);
 const {data:vehicles,error}=await db.from("pns_vehicles").select("id,vehicle_number,insurance_expiry,puc_expiry,fitness_expiry").not("status","eq","Inactive");
 if(error)return reply({error:"Unable to read vehicle register"},500);
 const docs=[["insurance_expiry","Insurance"],["puc_expiry","PUC"],["fitness_expiry","Fitness"]] as const;
 const sent=[],skipped=[],failed=[];
 for(const v of vehicles??[])for(const [field,label] of docs){
  const expiry=(v as Record<string,unknown>)[field];
  if(typeof expiry!=="string"||expiry<dateOnly(today)||expiry>dateOnly(end))continue;
  const days=Math.round((Date.parse(expiry+"T00:00:00Z")-Date.parse(dateOnly(today)+"T00:00:00Z"))/86400000);
  if(![30,15,7,0].includes(days))continue;
  const stage=days;
  let {data:claim,error:claimError}=await db.from("pns_vehicle_expiry_alert_log").insert({vehicle_id:v.id,document_type:label,expiry_date:expiry,alert_stage:stage,delivery_status:"pending"}).select("id").single();
  if(claimError){
   const {data:retry,error:retryError}=await db.from("pns_vehicle_expiry_alert_log").update({delivery_status:"pending",attempted_at:new Date().toISOString(),error_message:null}).eq("vehicle_id",v.id).eq("document_type",label).eq("expiry_date",expiry).eq("alert_stage",stage).eq("delivery_status","failed").lt("attempted_at",new Date(Date.now()-60*60*1000).toISOString()).select("id").maybeSingle();
   if(retryError||!retry){skipped.push({vehicle:v.vehicle_number,document:label,stage,reason:"Already sent, recently attempted, or alert log unavailable"});continue;}
   claim=retry;claimError=null;
  }
  if(!claim)continue;
  const status=days===0?"Expires today":`${days} days remaining`;
  const body={messaging_product:"whatsapp",to:ownerPhone,type:"template",template:{name:template,language:{code:language},components:[{type:"body",parameters:[{type:"text",text:v.vehicle_number},{type:"text",text:label},{type:"text",text:expiry},{type:"text",text:status}]}]}};
  try{
   const version=Deno.env.get("META_GRAPH_API_VERSION")||"v22.0";
   const response=await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`,{method:"POST",headers:{"Authorization":`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(body)});
   const result=await response.json();
   if(!response.ok)throw new Error(JSON.stringify(result).slice(0,900));
   const messageId=result?.messages?.[0]?.id??null;
   await db.from("pns_vehicle_expiry_alert_log").update({delivery_status:"sent",provider_message_id:messageId,sent_at:new Date().toISOString(),error_message:null}).eq("id",claim.id);
   sent.push({vehicle:v.vehicle_number,document:label,stage,message_id:messageId});
  }catch(e){
   await db.from("pns_vehicle_expiry_alert_log").update({delivery_status:"failed",error_message:String(e).slice(0,900)}).eq("id",claim.id);
   failed.push({vehicle:v.vehicle_number,document:label,stage,error:String(e)});
  }
 }
 return reply({success:failed.length===0,sent_count:sent.length,skipped_count:skipped.length,failed_count:failed.length,sent,skipped,failed});
});
