// Runs the actual migration against embedded PostgreSQL, with small Supabase schema stubs.
// This tests SQL/RLS semantics, not Supabase Auth, PostgREST or the Storage HTTP service.
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create table auth.users(id uuid primary key,email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  grant usage on schema public,auth to anon,authenticated;
  grant execute on function auth.uid() to anon,authenticated;
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets,name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon,authenticated;
  grant select,insert,update,delete on storage.objects to anon,authenticated;
`);
await db.exec(
  await readFile(
    new URL('../supabase/migrations/202612220001_initial.sql', import.meta.url),
    'utf8',
  ),
);
const A = '10000000-0000-0000-0000-000000000001',
  B = '10000000-0000-0000-0000-000000000002';
const admin = '20000000-0000-0000-0000-000000000001',
  editor = '20000000-0000-0000-0000-000000000002',
  other = '20000000-0000-0000-0000-000000000003',
  outsider = '20000000-0000-0000-0000-000000000004';
const categoryA = '30000000-0000-0000-0000-000000000001',
  categoryB = '30000000-0000-0000-0000-000000000002';
await db.exec(`
  insert into auth.users(id) values ('${admin}'),('${editor}'),('${other}'),('${outsider}');
  insert into public.workspaces(id,name,slug) values ('${A}','Company A','company-a'),('${B}','Company B','company-b');
  insert into public.workspace_members values ('${A}','${admin}','admin'),('${A}','${editor}','editor'),('${B}','${other}','admin');
  insert into public.categories(id,workspace_id,name) values ('${categoryA}','${A}','A category'),('${categoryB}','${B}','B category');
  insert into public.articles(workspace_id,title,slug,author,status,content,category_id) values
  ('${A}','A draft','draft','Author A','draft','Secret A','${categoryA}'),
  ('${A}','A live','live','Author A','published','Public A','${categoryA}'),
  ('${B}','B draft','draft','Author B','draft','Secret B','${categoryB}'),
  ('${B}','B live','live','Author B','published','Public B','${categoryB}');
  insert into storage.objects(bucket_id,name) values ('cms-private','${A}/private.png'),('cms-private','${B}/private.png'),('cms-public','${A}/public.png'),('cms-public','${B}/public.png');
`);
let passed = 0;
async function as(role, user, action) {
  await db.exec('begin');
  try {
    await db.exec(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user || '',
    ]);
    await action();
  } finally {
    await db.exec('rollback');
  }
}
async function test(name, role, user, action) {
  await as(role, user, action);
  passed++;
  console.log(`PASS ${name}`);
}
async function scalar(sql, params = []) {
  const { rows } = await db.query(sql, params);
  return Object.values(rows[0])[0];
}
async function deny(sql, params = []) {
  await assert.rejects(db.query(sql, params));
}
await test('anonymous cannot read base articles', 'anon', null, () =>
  deny('select * from public.articles'),
);
await test('anonymous cannot enumerate workspaces', 'anon', null, () =>
  deny('select * from public.workspaces'),
);
await test('anonymous cannot read memberships', 'anon', null, () =>
  deny('select * from public.workspace_members'),
);
await test('anonymous cannot read categories', 'anon', null, () =>
  deny('select * from public.categories'),
);
await test('anonymous cannot write articles', 'anon', null, () =>
  deny(
    `insert into public.articles(workspace_id,title,slug,author) values ('${A}','Bad','bad','Bad')`,
  ),
);
await test(
  'delivery lists only the chosen company publication',
  'anon',
  null,
  async () => {
    const { rows } = await db.query(
      "select * from public.list_published_articles('company-a')",
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, 'A live');
    assert.equal(rows[0].content, undefined);
  },
);
await test(
  'delivery never returns drafts by guessed slug',
  'anon',
  null,
  async () => {
    assert.equal(
      await scalar(
        "select count(*) from public.get_published_article('company-a','draft')",
      ),
      0,
    );
  },
);
await test(
  'same slug resolves in the chosen workspace',
  'anon',
  null,
  async () => {
    assert.equal(
      await scalar(
        "select content from public.get_published_article('company-b','live')",
      ),
      'Public B',
    );
  },
);
await test('unknown workspace returns no content', 'anon', null, async () => {
  assert.equal(
    await scalar(
      "select count(*) from public.list_published_articles('unknown')",
    ),
    0,
  );
});
await test('delivery pagination works', 'anon', null, async () => {
  assert.equal(
    await scalar(
      "select count(*) from public.list_published_articles('company-a',20,1)",
    ),
    0,
  );
});
await test(
  'editor can read own drafts, not another company',
  'authenticated',
  editor,
  async () => {
    assert.equal(await scalar('select count(*) from public.articles'), 2);
    assert.equal(
      await scalar(
        `select count(*) from public.articles where workspace_id='${B}'`,
      ),
      0,
    );
  },
);
await test(
  'membership list is workspace scoped',
  'authenticated',
  editor,
  async () => {
    assert.equal(
      await scalar('select count(*) from public.workspace_members'),
      2,
    );
  },
);
await test(
  'editor can create, publish, unpublish and delete own content',
  'authenticated',
  editor,
  async () => {
    const { rows } = await db.query(
      `insert into public.articles(workspace_id,title,slug,author,content) values ('${A}','New','new','Editor','Body') returning id`,
    );
    const id = rows[0].id;
    await db.query(
      "update public.articles set status='published' where id=$1",
      [id],
    );
    assert.equal(
      await scalar(
        "select count(*) from public.get_published_article('company-a','new')",
      ),
      1,
    );
    assert.ok(
      await scalar('select published_at from public.articles where id=$1', [
        id,
      ]),
    );
    await db.query("update public.articles set status='draft' where id=$1", [
      id,
    ]);
    assert.equal(
      await scalar(
        "select count(*) from public.get_published_article('company-a','new')",
      ),
      0,
    );
    assert.equal(
      await scalar('select published_at from public.articles where id=$1', [
        id,
      ]),
      null,
    );
    await db.query('delete from public.articles where id=$1', [id]);
    assert.equal(
      await scalar('select count(*) from public.articles where id=$1', [id]),
      0,
    );
  },
);
await test(
  'editor cannot create in another company',
  'authenticated',
  editor,
  () =>
    deny(
      `insert into public.articles(workspace_id,title,slug,author) values ('${B}','Bad','bad','Bad')`,
    ),
);
await test(
  'editor cannot update another company',
  'authenticated',
  editor,
  async () => {
    assert.equal(
      (
        await db.query(
          `update public.articles set title='Bad' where workspace_id='${B}' returning id`,
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'editor cannot delete another company',
  'authenticated',
  editor,
  async () => {
    assert.equal(
      (
        await db.query(
          `delete from public.articles where workspace_id='${B}' returning id`,
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'article cannot reference another company category',
  'authenticated',
  editor,
  () =>
    deny(
      `update public.articles set category_id='${categoryB}' where workspace_id='${A}'`,
    ),
);
await test(
  'article cannot move to another company',
  'authenticated',
  editor,
  () =>
    deny(
      `update public.articles set workspace_id='${B}',category_id=null where workspace_id='${A}'`,
    ),
);
await test(
  'duplicate slugs are rejected within a workspace',
  'authenticated',
  editor,
  () =>
    deny(
      `insert into public.articles(workspace_id,title,slug,author) values ('${A}','Duplicate','live','Editor')`,
    ),
);
await test('private media cannot be published', 'authenticated', editor, () =>
  deny(
    `update public.articles set content='<img src="/storage/v1/object/sign/cms-private/secret">',status='published' where slug='draft'`,
  ),
);
await test(
  'editor can manage own categories',
  'authenticated',
  editor,
  async () => {
    await db.query(
      `insert into public.categories(workspace_id,name) values ('${A}','New category')`,
    );
    assert.equal(await scalar('select count(*) from public.categories'), 2);
    await db.query(
      "update public.categories set name='Changed' where name='New category'",
    );
    await db.query("delete from public.categories where name='Changed'");
  },
);
await test(
  'referenced categories cannot be deleted',
  'authenticated',
  editor,
  () => deny(`delete from public.categories where id='${categoryA}'`),
);
await test(
  'editor cannot create categories in another company',
  'authenticated',
  editor,
  () =>
    deny(
      `insert into public.categories(workspace_id,name) values ('${B}','Bad')`,
    ),
);
await test(
  'editor cannot rename workspace',
  'authenticated',
  editor,
  async () => {
    assert.equal(
      (
        await db.query(
          `update public.workspaces set name='Bad' where id='${A}' returning id`,
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'admin can rename own workspace',
  'authenticated',
  admin,
  async () => {
    assert.equal(
      (
        await db.query(
          `update public.workspaces set name='Renamed' where id='${A}' returning id`,
        )
      ).rows.length,
      1,
    );
  },
);
await test(
  'admin cannot rename other workspace',
  'authenticated',
  admin,
  async () => {
    assert.equal(
      (
        await db.query(
          `update public.workspaces set name='Bad' where id='${B}' returning id`,
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'admin cannot change workspace API slug',
  'authenticated',
  admin,
  () => deny(`update public.workspaces set slug='changed' where id='${A}'`),
);
await test('editor cannot self-promote', 'authenticated', editor, () =>
  deny(
    `update public.workspace_members set role='admin' where user_id='${editor}'`,
  ),
);
await test(
  'user cannot join a guessed workspace',
  'authenticated',
  outsider,
  () =>
    deny(
      `insert into public.workspace_members values ('${A}','${outsider}','admin')`,
    ),
);
await test(
  'nonmember sees no private records',
  'authenticated',
  outsider,
  async () => {
    for (const table of [
      'articles',
      'categories',
      'workspaces',
      'workspace_members',
    ])
      assert.equal(await scalar(`select count(*) from public.${table}`), 0);
  },
);
await test(
  'cross-company checks are symmetric',
  'authenticated',
  other,
  async () => {
    assert.equal(
      await scalar(
        `select count(*) from public.articles where workspace_id='${A}'`,
      ),
      0,
    );
    assert.equal(await scalar('select count(*) from public.articles'), 2);
  },
);
await test(
  'anonymous cannot enumerate storage objects',
  'anon',
  null,
  async () => {
    assert.equal(await scalar('select count(*) from storage.objects'), 0);
  },
);
await test(
  'editor sees only own storage objects',
  'authenticated',
  editor,
  async () => {
    assert.equal(await scalar('select count(*) from storage.objects'), 2);
  },
);
await test(
  'editor can upload and delete own storage objects',
  'authenticated',
  editor,
  async () => {
    await db.query(
      `insert into storage.objects(bucket_id,name) values ('cms-private','${A}/new.png')`,
    );
    assert.equal(
      (
        await db.query(
          `delete from storage.objects where name='${A}/new.png' returning id`,
        )
      ).rows.length,
      1,
    );
  },
);
await test(
  'editor cannot upload to another company path',
  'authenticated',
  editor,
  () =>
    deny(
      `insert into storage.objects(bucket_id,name) values ('cms-private','${B}/new.png')`,
    ),
);
await test(
  'malformed storage paths are rejected',
  'authenticated',
  editor,
  () =>
    deny(
      "insert into storage.objects(bucket_id,name) values ('cms-private','not-a-workspace/new.png')",
    ),
);
await test(
  'editor cannot delete another company media',
  'authenticated',
  editor,
  async () => {
    assert.equal(
      (
        await db.query(
          `delete from storage.objects where name='${B}/private.png' returning id`,
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'media cannot be overwritten or moved',
  'authenticated',
  editor,
  async () => {
    assert.equal(
      (
        await db.query(
          `update storage.objects set name='${B}/moved.png' returning id`,
        )
      ).rows.length,
      0,
    );
  },
);
await test('anonymous cannot upload media', 'anon', null, () =>
  deny(
    `insert into storage.objects(bucket_id,name) values ('cms-public','${A}/bad.png')`,
  ),
);
const buckets = (await db.query('select * from storage.buckets order by id'))
  .rows;
assert.equal(buckets[0].public, false);
assert.equal(buckets[1].public, true);
for (const bucket of buckets) {
  assert.equal(Number(bucket.file_size_limit), 5242880);
  assert.equal(bucket.allowed_mime_types.includes('image/svg+xml'), false);
}
passed++;
console.log('PASS bucket visibility, size and MIME configuration');
await db.close();
console.log(
  `\n${passed} security checks passed against embedded PostgreSQL. Live Supabase verification is still required.`,
);
