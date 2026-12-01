import { db,send,method,bodyOf,requireUser } from '../lib/api.js';
import { ObjectId } from 'mongodb';
const allowedEvents=new Set(['bill.created','bill.updated','bill.deleted']);
function validHttpsUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!['localhost','127.0.0.1','::1'].includes(u.hostname)&&!u.hostname.endsWith('.local')&&u.username===''&&u.password===''}catch{return false}}
export default async function handler(req,res){
  if(!method(req,res,['GET','POST','DELETE']))return;
  const user=await requireUser(req,res);if(!user)return;
  try{
    const collection=(await db()).collection('webhook_subscriptions'),ownerId=user._id.toString();
    if(req.method==='GET'){const rows=await collection.find({ownerId}).sort({createdAt:-1}).toArray();return send(res,200,{data:rows.map(({_id,url,events,enabled,createdAt})=>({id:_id.toString(),url,events,enabled,createdAt}))})}
    const body=bodyOf(req);
    if(req.method==='POST'){
      if(!validHttpsUrl(body.url)||!Array.isArray(body.events)||!body.events.length||body.events.some(event=>!allowedEvents.has(event)))return send(res,400,{error:'Provide a public HTTPS url and one or more supported events.'});
      const doc={ownerId,url:body.url,events:body.events,enabled:true,createdAt:new Date()};const result=await collection.insertOne(doc);return send(res,201,{data:{id:result.insertedId.toString(),url:doc.url,events:doc.events,enabled:true,createdAt:doc.createdAt}})
    }
    if(typeof body.id!=='string')return send(res,400,{error:'Provide webhook id in the JSON body.'});
    if(!ObjectId.isValid(body.id))return send(res,404,{error:'Webhook not found'});const {deletedCount}=await collection.deleteOne({_id:new ObjectId(body.id),ownerId});if(!deletedCount)return send(res,404,{error:'Webhook not found'});return send(res,200,{data:{id:body.id,deleted:true}})
  }catch(error){console.error('Webhook API error',error);return send(res,error.status||500,{error:error.status?error.message:'Request failed'})}
}

