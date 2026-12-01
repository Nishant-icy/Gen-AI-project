import { db,send,method,requireUser,asBill } from '../lib/api.js';
export default async function handler(req,res){
  if(!method(req,res,['POST']))return;
  const user=await requireUser(req,res);if(!user)return;
  if(!process.env.GEMINI_API_KEY)return send(res,503,{error:'GEMINI_API_KEY is not configured'});
  try{
    const docs=await (await db()).collection('bills').find({ownerId:user._id.toString()}).sort({due:1}).toArray();
    const prompt='You are a concise monthly budgeting assistant. Analyze the JSON bill list and give one practical, nonjudgmental insight in 2 sentences or fewer. Mention upcoming commitments or a simple saving opportunity. Do not claim to move money, make payments, or provide investment advice. Data: '+JSON.stringify(docs.map(asBill));
    const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL||'gemini-2.5-flash')}:generateContent`,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.4,maxOutputTokens:120}}),signal:AbortSignal.timeout(15000)});
    const result=await response.json();if(!response.ok){console.error('Gemini API error',response.status,result.error?.message);return send(res,502,{error:'The Gemini service could not create an insight'})}
    const insight=result.candidates?.[0]?.content?.parts?.map(part=>part.text||'').join('').trim();if(!insight)return send(res,502,{error:'Gemini returned no insight'});
    return send(res,200,{data:{insight,model:process.env.GEMINI_MODEL||'gemini-2.5-flash'}})
  }catch(error){console.error('Insight API error',error);return send(res,error.name==='TimeoutError'?504:500,{error:'Could not create an insight'})}
}

