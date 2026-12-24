// Explicitly opt-in HTTP tests. Never use real company accounts or data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { fixtures, validateLiveTarget } from './live-safety.mjs';
const env=process.env;
let applicationUrl='';
try {const config=await readFile(new URL('../.env.local',import.meta.url),'utf8');applicationUrl=config.match(/^VITE_SUPABASE_URL\s*=\s*["']?([^\s"']+)/m)?.[1] || '';}
catch(error){if(error.code!=='ENOENT')throw error;}
validateLiveTarget(env,applicationUrl);
const client=()=>createClient(env.SUPABASE_URL,env.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const anon=client();
const actors=fixtures.map((fixture,index)=>({...fixture,client:client(),password:env[index===0?'TEST_A_EDITOR_PASSWORD':'TEST_B_EDITOR_PASSWORD']}));
const ok=({data,error})=>{if(error)throw new Error(error.message);return data;};
const empty=result=>assert.equal(ok(result).length,0);
const denied=result=>assert.ok(result.error || result.data?.length===0,'Expected denial');
const prefix=`cms-test-${crypto.randomUUID()}`;
const created=[];let count=0;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6vzcAAAAASUVORK5CYII=','base64');
async function check(name,fn){await fn();count++;console.log(`PASS ${name}`);}
const get=(actor,visitor=anon)=>visitor.rpc('get_published_article',{workspace_slug:actor.slug,article_slug:prefix});
try {
  for(const actor of actors){
    actor.user=ok(await actor.client.auth.signInWithPassword({email:actor.email,password:actor.password})).user;
    const memberships=ok(await actor.client.from('workspace_members').select('*').eq('user_id',actor.user.id));
    assert.equal(memberships.length,1,'Fixture users must have exactly one membership');
    assert.equal(memberships[0].workspace_id,actor.id);assert.equal(memberships[0].role,'editor');
    const workspace=ok(await actor.client.from('workspaces').select('*').eq('id',actor.id).single());
    assert.equal(workspace.slug,actor.slug);assert.ok(workspace.name.startsWith('DISPOSABLE'));
  }
  assert.notEqual(actors[0].user.id,actors[1].user.id);
  for(const [index,owner] of actors.entries()){
    const other=actors[1-index];const own=owner.client;const foreign=other.client;
    const category=ok(await own.from('categories').insert({workspace_id:owner.id,name:prefix}).select().single());
    created.push({type:'category',owner,id:category.id});
    let article=ok(await own.from('articles').insert({workspace_id:owner.id,title:'Disposable draft',slug:prefix,summary:'Test only',author:'Isolation fixture',content:'<p>Private draft</p>',category_id:category.id,status:'draft'}).select().single());
    created.push({type:'article',owner,id:article.id});
    await check(`${owner.slug}: own draft readable`,async()=>assert.equal(ok(await own.from('articles').select('id').eq('id',article.id)).length,1));
    await check(`${owner.slug}: anonymous base tables denied`,async()=>{for(const table of ['articles','categories','workspace_members','workspaces'])assert.ok((await anon.from(table).select('*')).error);});
    await check(`${owner.slug}: anonymous delivery excludes drafts`,async()=>{empty(await get(owner));assert.ok(!ok(await anon.rpc('list_published_articles',{workspace_slug:owner.slug})).some(a=>a.id===article.id));});
    await check(`${owner.slug}: foreign read denied`,async()=>{empty(await foreign.from('articles').select('*').eq('id',article.id));empty(await foreign.from('categories').select('*').eq('id',category.id));empty(await foreign.from('workspace_members').select('*').eq('workspace_id',owner.id));});
    await check(`${owner.slug}: foreign modification denied`,async()=>{
      denied(await foreign.from('articles').update({title:'UNEXPECTED'}).eq('id',article.id).select());
      denied(await foreign.from('articles').delete().eq('id',article.id).select());
      denied(await foreign.from('categories').update({name:'UNEXPECTED'}).eq('id',category.id).select());
      denied(await foreign.from('categories').delete().eq('id',category.id).select());
      assert.equal(ok(await own.from('articles').select('title').eq('id',article.id).single()).title,article.title);
    });
    await check(`${owner.slug}: self-promotion denied`,async()=>denied(await own.from('workspace_members').update({role:'admin'}).eq('workspace_id',owner.id).eq('user_id',owner.user.id).select()));
    await check(`${owner.slug}: editor workspace rename denied`,async()=>denied(await own.from('workspaces').update({name:'UNEXPECTED'}).eq('id',owner.id).select()));
    await check(`${owner.slug}: published content intentionally public`,async()=>{
      article=ok(await own.from('articles').update({status:'published'}).eq('id',article.id).select().single());
      assert.equal(ok(await get(owner))[0].id,article.id);
      assert.equal(ok(await get(owner,foreign))[0].id,article.id);
      assert.ok(ok(await anon.rpc('list_published_articles',{workspace_slug:owner.slug})).some(a=>a.id===article.id));
      empty(await foreign.from('articles').select('*').eq('id',article.id));
    });
    await check(`${owner.slug}: unpublish removes delivery`,async()=>{ok(await own.from('articles').update({status:'draft'}).eq('id',article.id).select().single());empty(await get(owner));});
    for(const bucket of ['cms-private','cms-public']){
      const path=`${owner.id}/${prefix}.png`;
      created.push({type:'media',owner,bucket,path});
      ok(await own.storage.from(bucket).upload(path,png,{contentType:'image/png'}));
      await check(`${owner.slug} ${bucket}: owner download and foreign list isolation`,async()=>{ok(await own.storage.from(bucket).download(path));empty(await foreign.storage.from(bucket).list(owner.id,{search:prefix}));});
      await check(`${owner.slug} ${bucket}: foreign overwrite/delete denied`,async()=>{
        assert.ok((await foreign.storage.from(bucket).update(path,png,{contentType:'image/png'})).error);
        denied(await foreign.storage.from(bucket).remove([path]));ok(await own.storage.from(bucket).download(path));
      });
      const forbiddenPath=`${owner.id}/${prefix}-forbidden.png`;
      created.push({type:'media',owner,bucket,path:forbiddenPath});
      await check(`${owner.slug} ${bucket}: foreign and anonymous upload denied`,async()=>{
        assert.ok((await foreign.storage.from(bucket).upload(forbiddenPath,png,{contentType:'image/png'})).error);
        assert.ok((await anon.storage.from(bucket).upload(forbiddenPath,png,{contentType:'image/png'})).error);
      });
      const {publicUrl}=own.storage.from(bucket).getPublicUrl(path);
      if(bucket==='cms-private'){
        await check(`${owner.slug}: private downloads and signing denied to outsiders`,async()=>{
          for(const visitor of [anon,foreign]){assert.ok((await visitor.storage.from(bucket).download(path)).error);assert.ok((await visitor.storage.from(bucket).createSignedUrl(path,60)).error);}
          assert.equal((await fetch(publicUrl)).ok,false);
          const {signedUrl}=ok(await own.storage.from(bucket).createSignedUrl(path,60));assert.equal((await fetch(signedUrl)).ok,true);
        });
      } else await check(`${owner.slug}: public media deliberately available anonymously`,async()=>assert.equal((await fetch(publicUrl)).ok,true));
    }
  }
  console.log(`\n${count} hosted checks passed. Public publications and public images are intentionally readable by everyone.`);
} finally {
  for(const artifact of created.reverse()){
    try {
      if(artifact.type==='media')ok(await artifact.owner.client.storage.from(artifact.bucket).remove([artifact.path]));
      else {const table=artifact.type==='article'?'articles':'categories';ok(await artifact.owner.client.from(table).delete().eq('workspace_id',artifact.owner.id).eq('id',artifact.id));empty(await artifact.owner.client.from(table).select('id').eq('id',artifact.id));}
    } catch {process.exitCode=1;console.error(`Cleanup failed for ${artifact.type}; inspect disposable fixtures with prefix ${prefix}.`);}
  }
  await Promise.all(actors.map(a=>a.client.auth.signOut()));
}
