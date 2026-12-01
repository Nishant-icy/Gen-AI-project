import { db,send,method,bodyOf,requireUser } from '../lib/api.js';
export default async function handler(req,res){
  if(!method(req,res,['GET','PUT']))return;
  const user=await requireUser(req,res);if(!user)return;
  if(req.method==='GET')return send(res,200,{data:user.settings||{budget:0,dark:false}});
  const body=bodyOf(req);if(!Number.isFinite(Number(body.budget))||Number(body.budget)<0||typeof body.dark!=='boolean')return send(res,400,{error:'Settings must include a non-negative budget and a dark boolean.'});
  try{const settings={budget:Number(body.budget),dark:body.dark};await (await db()).collection('users').updateOne({_id:user._id},{$set:{settings,updatedAt:new Date()}});return send(res,200,{data:settings})}
  catch(error){console.error('Settings API error',error);return send(res,500,{error:'Could not save settings'})}
}

