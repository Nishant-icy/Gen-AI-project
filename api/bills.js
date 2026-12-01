import { randomUUID } from 'node:crypto';
import { db,send,method,bodyOf,requireUser,notifyHooks,asBill,validBill } from '../lib/api.js';
export default async function handler(req,res){
  if(!method(req,res,['GET','POST','PATCH','DELETE']))return;
  const user=await requireUser(req,res);if(!user)return;
  try{
    const collection=(await db()).collection('bills'),ownerId=user._id.toString();
    if(req.method==='GET'){const docs=await collection.find({ownerId}).sort({due:1}).toArray();return send(res,200,{data:docs.map(asBill)})}
    const body=bodyOf(req);
    if(req.method==='POST'){
      if(!validBill(body))return send(res,400,{error:'Invalid bill. Check name, amount, due date, category, frequency, type, and paid status.'});
      const id=typeof body.id==='string'&&/^[0-9a-f-]{36}$/i.test(body.id)?body.id:randomUUID();const doc={...asBill({...body,id}),ownerId,createdAt:new Date(),updatedAt:new Date()};try{await collection.insertOne(doc)}catch(error){if(error.code===11000){const existing=await collection.findOne({ownerId,id});if(existing)return send(res,200,{data:asBill(existing)})}throw error}const bill=asBill(doc);await notifyHooks(user._id,'bill.created',bill);return send(res,201,{data:bill});
    }
    if(req.method==='PATCH'){
      if(typeof body.id!=='string'||!validBill(body))return send(res,400,{error:'Include an id and a valid bill object.'});
      const updated=await collection.findOneAndUpdate({id:body.id,ownerId},{$set:{...asBill(body),updatedAt:new Date()}},{returnDocument:'after'});
      if(!updated)return send(res,404,{error:'Bill not found'});const bill=asBill(updated);await notifyHooks(user._id,'bill.updated',bill);return send(res,200,{data:bill});
    }
    const id=body.id||req.query?.id;if(typeof id!=='string')return send(res,400,{error:'Provide the bill id in the JSON body or ?id=...'});
    const doc=await collection.findOneAndDelete({id,ownerId});if(!doc)return send(res,404,{error:'Bill not found'});const bill=asBill(doc);await notifyHooks(user._id,'bill.deleted',bill);return send(res,200,{data:bill});
  }catch(error){console.error('Bills API error',error);return send(res,error.status||500,{error:error.status?error.message:'Request failed'})}
}

