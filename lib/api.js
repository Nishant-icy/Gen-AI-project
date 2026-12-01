import { MongoClient, ObjectId } from 'mongodb';
import { createHmac, timingSafeEqual } from 'node:crypto';

let databasePromise;
export async function db() {
  const uri=process.env.MONGODB_URI;
  if(!uri) throw Object.assign(new Error('MONGODB_URI is not configured'),{status:503});
  if(!databasePromise)databasePromise=(async()=>{
    const client=new MongoClient(uri,{maxPoolSize:5,serverSelectionTimeoutMS:8000});
    try{
      await client.connect();
      const database=client.db(process.env.MONGODB_DB||'monthly_bill_tracker');
      await Promise.all([database.collection('users').createIndex({email:1},{unique:true}),database.collection('bills').createIndex({ownerId:1,id:1},{unique:true}),database.collection('bills').createIndex({ownerId:1,due:1}),database.collection('webhook_subscriptions').createIndex({ownerId:1})]);
      return database;
    }catch(error){
      // Do not cache a failed connection, otherwise a warm server keeps failing until it restarts.
      databasePromise=undefined;client.close().catch(()=>{});
      console.error('MongoDB connection failed:',error.message);
      throw Object.assign(new Error('Could not reach the database. Check MONGODB_URI and MongoDB Atlas Network Access.'),{status:503});
    }
  })();
  return databasePromise;
}
export function send(res,status,body){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(body))}
export function method(req,res,allowed){if(!allowed.includes(req.method)){res.setHeader('Allow',allowed.join(', '));send(res,405,{error:'Method not allowed'});return false}return true}
export function bodyOf(req){return typeof req.body==='string'?JSON.parse(req.body||'{}'):req.body||{}}
function sessionSecret(){const secret=process.env.SESSION_SECRET||'';if(secret.length<32)throw Object.assign(new Error('SESSION_SECRET must contain at least 32 characters'),{status:503});return secret}
function isHttps(req){return req?.headers?.['x-forwarded-proto']?.split(',')[0].trim()==='https'||!!req?.socket?.encrypted}
const COOKIE_MAX_AGE=60*60*24*30;
function cookieFlags(req){return `Path=/; HttpOnly; SameSite=Lax${isHttps(req)?'; Secure':''}`}
export function sessionCookie(userId,req){const expires=Math.floor(Date.now()/1000)+COOKIE_MAX_AGE;const payload=`${userId}.${expires}`;const signature=createHmac('sha256',sessionSecret()).update(payload).digest('base64url');return `ledger_session=${payload}.${signature}; ${cookieFlags(req)}; Max-Age=${COOKIE_MAX_AGE}`}
export function clearSessionCookie(req){return `ledger_session=; ${cookieFlags(req)}; Max-Age=0`}
export async function requireUser(req,res){
  const bearer=req.headers.authorization?.replace(/^Bearer\s+/i,'')||'',apiKey=process.env.API_KEY||'';
  if(apiKey.length>=32&&bearer.length===apiKey.length&&timingSafeEqual(Buffer.from(bearer),Buffer.from(apiKey))){const email=(process.env.API_KEY_OWNER_EMAIL||'').toLowerCase();if(!email){send(res,503,{error:'API_KEY_OWNER_EMAIL is not configured'});return null}try{const user=await(await db()).collection('users').findOne({email},{projection:{email:1,name:1,settings:1}});if(!user){send(res,401,{error:'API key account not found'});return null}return user}catch(error){send(res,error.status||500,{error:'Could not verify API key account'});return null}}
  const cookie=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('ledger_session='));
  const token=cookie?.slice('ledger_session='.length)||'';const parts=token.split('.');
  if(parts.length!==3||!ObjectId.isValid(parts[0])||!/^\d+$/.test(parts[1])){send(res,401,{error:'Sign in to continue'});return null}
  const payload=`${parts[0]}.${parts[1]}`;let expected;
  try{expected=createHmac('sha256',sessionSecret()).update(payload).digest('base64url')}catch(error){send(res,error.status||503,{error:error.message});return null}
  const a=Buffer.from(parts[2]),b=Buffer.from(expected);
  if(a.length!==b.length||!timingSafeEqual(a,b)||Number(parts[1])<Date.now()/1000){send(res,401,{error:'Your session expired. Please sign in again.'});return null}
  try{const user=await (await db()).collection('users').findOne({_id:new ObjectId(parts[0])},{projection:{email:1,name:1,settings:1}});if(!user){send(res,401,{error:'Account not found'});return null}return user}
  catch(error){console.error('Session lookup failed',error);send(res,error.status||500,{error:error.status?error.message:'Could not verify your session'});return null}
}
export async function notifyHooks(ownerId,event,data){
  const database=await db();const hooks=await database.collection('webhook_subscriptions').find({ownerId:ownerId.toString(),enabled:true,events:event}).toArray();
  const secret=process.env.WEBHOOK_SECRET;if(!secret||!hooks.length)return;
  const payload=JSON.stringify({id:globalThis.crypto.randomUUID(),event,createdAt:new Date().toISOString(),data});const signature=createHmac('sha256',secret).update(payload).digest('hex');
  await Promise.allSettled(hooks.map(async hook=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);try{await fetch(hook.url,{method:'POST',headers:{'content-type':'application/json','x-ledger-signature':`sha256=${signature}`},body:payload,signal:controller.signal})}catch(error){console.error('Webhook delivery failed',hook._id,error.message)}finally{clearTimeout(timer)}}));
}
export function asBill(doc){return {id:doc.id,name:doc.name,amount:Number(doc.amount),due:doc.due,category:doc.category,frequency:doc.frequency,method:doc.method||'',type:doc.type,paid:!!doc.paid}}
export function validBill(b){return b&&typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=50&&Number.isFinite(Number(b.amount))&&Number(b.amount)>0&&Number(b.amount)<=100000000&&/^\d{4}-\d{2}-\d{2}$/.test(b.due)&&['Utilities','Entertainment','Housing','Internet','Phone','Health','Transport','Other'].includes(b.category)&&['Monthly','Weekly','Yearly','One-time'].includes(b.frequency)&&['bill','subscription'].includes(b.type)&&typeof b.paid==='boolean'}

