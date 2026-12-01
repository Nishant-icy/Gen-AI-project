import { promisify } from 'node:util';
import { scrypt as scryptCallback, randomBytes, timingSafeEqual } from 'node:crypto';
import { db,send,method,bodyOf,sessionCookie,clearSessionCookie } from '../lib/api.js';
const scrypt=promisify(scryptCallback);
async function passwordHash(password,salt){return (await scrypt(password,salt,64)).toString('hex')}
export default async function handler(req,res){
  if(!method(req,res,['GET','POST']))return;
  try{
    if(req.method==='POST'&&bodyOf(req).action==='logout'){res.setHeader('Set-Cookie',clearSessionCookie());return send(res,200,{data:{signedOut:true}})}
    const database=await db(),users=database.collection('users');
    if(req.method==='GET'){
      const cookie=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('ledger_session='));
      const token=cookie?.slice('ledger_session='.length)||'';const parts=token.split('.');
      if(parts.length!==3){return send(res,401,{error:'Sign in to continue'})}
      const {requireUser}=await import('../lib/api.js');const user=await requireUser(req,res);if(!user)return;
      return send(res,200,{data:{id:user._id.toString(),name:user.name,email:user.email,settings:user.settings||{budget:0,dark:false}}});
    }
    const {action,name,email,password}=bodyOf(req);
    if(typeof email!=='string'||!/^\S+@\S+\.\S+$/.test(email)||email.length>254||typeof password!=='string'||password.length<12||password.length>128)return send(res,400,{error:'Enter a valid email and a password between 12 and 128 characters.'});
    const normalizedEmail=email.trim().toLowerCase();let user;
    if(action==='signup'){
      if(typeof name!=='string'||!name.trim()||name.trim().length>60)return send(res,400,{error:'Enter a name up to 60 characters.'});
      const salt=randomBytes(16).toString('hex');const digest=await passwordHash(password,salt);
      try{const result=await users.insertOne({name:name.trim(),email:normalizedEmail,passwordSalt:salt,passwordHash:digest,settings:{budget:0,dark:false},createdAt:new Date()});user={_id:result.insertedId,name:name.trim(),email:normalizedEmail,settings:{budget:0,dark:false}}}
      catch(error){if(error.code===11000)return send(res,409,{error:'An account with that email already exists.'});throw error}
    }else if(action==='login'){
      user=await users.findOne({email:normalizedEmail});
      if(!user)return send(res,401,{error:'Email or password is incorrect.'});
      const supplied=Buffer.from(await passwordHash(password,user.passwordSalt),'hex'),stored=Buffer.from(user.passwordHash,'hex');
      if(supplied.length!==stored.length||!timingSafeEqual(supplied,stored))return send(res,401,{error:'Email or password is incorrect.'});
    }else return send(res,400,{error:'Action must be signup or login.'});
    res.setHeader('Set-Cookie',sessionCookie(user._id.toString()));
    return send(res,200,{data:{id:user._id.toString(),name:user.name,email:user.email,settings:user.settings||{budget:0,dark:false}}});
  }catch(error){console.error('Account API error',error);return send(res,error.status||500,{error:error.status?error.message:'Account request failed'})}
}

