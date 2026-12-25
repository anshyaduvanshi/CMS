import { knowledgeBaseChecks } from './kb-checks.mjs';
import { templateChecks } from './template-checks.mjs';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin;
create schema auth; create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema public,auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
const migration = (name) =>
  readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
await db.exec(await migration('202612220001_initial.sql'));
const A = '10000000-0000-0000-0000-000000000001',
  B = '10000000-0000-0000-0000-000000000002';
const alice = '20000000-0000-0000-0000-000000000001',
  bob = '20000000-0000-0000-0000-000000000002';
const cat = '30000000-0000-0000-0000-000000000001',
  otherCat = '30000000-0000-0000-0000-000000000002';
const live = '40000000-0000-0000-0000-000000000001',
  draft = '40000000-0000-0000-0000-000000000002',
  foreign = '40000000-0000-0000-0000-000000000003';
await db.exec(`insert into auth.users(id) values('${alice}'),('${bob}');
insert into public.workspaces(id,name,slug) values('${A}','A','company-a'),('${B}','B','company-b');
insert into public.workspace_members values('${A}','${alice}','editor'),('${B}','${bob}','editor');
insert into public.categories(id,workspace_id,name) values('${cat}','${A}','Original category'),('${otherCat}','${B}','Foreign category');
insert into public.articles(id,workspace_id,title,slug,summary,content,author,category_id,status) values
('${live}','${A}','Version A','original','Original summary','<p>Live A</p>','Original author','${cat}','published'),
('${draft}','${A}','Private draft','draft','','<p>Secret</p>','Editor',null,'draft'),
('${foreign}','${B}','B live','original','','<p>B</p>','Editor B','${otherCat}','published');
insert into storage.objects(bucket_id,name) values('cms-public','${A}/live.png'),('cms-private','${A}/secret.png'),('cms-private','${B}/secret.png');`);
const beforeArticles = (
  await db.query('select * from public.articles order by id')
).rows;
const beforeWorkspaces = (
  await db.query('select * from public.workspaces order by id')
).rows;
const beforeAPI = (
  await db.query(
    "select * from public.get_published_article('company-a','original')",
  )
).rows;
const beforeList = (
  await db.query("select * from public.list_published_articles('company-a')")
).rows;
await db.exec(await migration('202612220002_publication_snapshots.sql'));
await db.exec(await migration('202612240001_revision_history.sql'));
await db.exec(await migration('202612240002_article_templates.sql'));
await db.exec(await migration('202612250001_knowledge_base.sql'));
let passed = 0;
async function test(name, role, user, fn) {
  await db.exec('begin');
  try {
    await db.exec(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [
      user || '',
    ]);
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  } finally {
    await db.exec('rollback');
  }
}
async function deny(sql, params = []) {
  await db.exec('savepoint rejection');
  try {
    await assert.rejects(db.query(sql, params));
  } finally {
    await db.exec('rollback to savepoint rejection');
    await db.exec('release savepoint rejection');
  }
}
const fields = (changes = {}) => ({
  title: 'Version B',
  slug: 'original',
  summary: 'Draft summary',
  content: '<p>Draft B</p>',
  author: 'Draft author',
  category_id: cat,
  ...changes,
});
async function save(
  id = live,
  revision = 1,
  publish = false,
  changes = {},
  workspace = A,
) {
  return (
    await db.query(
      'select * from public.save_article_draft($1,$2,$3,$4::jsonb,$5)',
      [workspace, id, revision, JSON.stringify(fields(changes)), publish],
    )
  ).rows[0];
}
const get = async (slug = 'original', workspace = 'company-a') =>
  (
    await db.query('select * from public.get_published_article($1,$2)', [
      workspace,
      slug,
    ])
  ).rows;
const read = async (id = live) =>
  (await db.query('select * from public.articles where id=$1', [id])).rows[0];
await test(
  'upgrade preserves all article data and workspaces',
  'postgres',
  null,
  async () => {
    const rows = (await db.query('select * from public.articles order by id'))
      .rows;
    assert.deepEqual(
      rows.map(({ revision, published_revision, tags, ...a }) => a),
      beforeArticles,
    );
    assert.deepEqual(
      (await db.query('select * from public.workspaces order by id')).rows,
      beforeWorkspaces,
    );
  },
);
await test(
  'upgrade preserves existing public endpoint shape, values, links and timestamps',
  'anon',
  null,
  async () => {
    assert.deepEqual(await get(), beforeAPI);
    assert.deepEqual(
      (
        await db.query(
          "select * from public.list_published_articles('company-a')",
        )
      ).rows,
      beforeList,
    );
  },
);
await test(
  'existing drafts are not backfilled into publications',
  'anon',
  null,
  async () => assert.equal((await get('draft')).length, 0),
);
await test(
  'save draft preserves entire public snapshot and list ordering timestamps',
  'authenticated',
  alice,
  async () => {
    const saved = await save();
    assert.equal(saved.title, 'Version B');
    assert.equal(saved.status, 'published');
    assert.equal(Number(saved.revision), 2);
    assert.equal(Number(saved.published_revision), 1);
    assert.deepEqual(await get(), beforeAPI);
    assert.deepEqual(
      (
        await db.query(
          "select * from public.list_published_articles('company-a')",
        )
      ).rows,
      beforeList,
    );
  },
);
await test(
  'explicit publish swaps snapshot to the current draft',
  'authenticated',
  alice,
  async () => {
    const saved = await save();
    const pub = await save(live, saved.revision, true);
    assert.equal((await get())[0].content, '<p>Draft B</p>');
    assert.equal(pub.revision, pub.published_revision);
  },
);
await test(
  'new drafts remain invisible until explicitly published',
  'authenticated',
  alice,
  async () => {
    const a = await save(null, null, false, { slug: 'new' });
    assert.equal((await get('new')).length, 0);
    await save(a.id, a.revision, true, { slug: 'new' });
    assert.equal((await get('new')).length, 1);
  },
);
await test(
  'stale save and stale publish both fail without changing live content',
  'authenticated',
  alice,
  async () => {
    await save();
    for (const publish of [false, true])
      await deny(
        'select * from public.save_article_draft($1,$2,1,$3::jsonb,$4)',
        [A, live, JSON.stringify(fields({ title: 'Lost update' })), publish],
      );
    assert.equal((await read()).title, 'Version B');
    assert.deepEqual(await get(), beforeAPI);
  },
);
await test('missing revision fails closed', 'authenticated', alice, async () =>
  deny('select * from public.save_article_draft($1,$2,null,$3::jsonb,false)', [
    A,
    live,
    JSON.stringify(fields()),
  ]),
);
await test('stale unpublish is rejected', 'authenticated', alice, async () => {
  await save();
  await deny('select * from public.unpublish_article($1,$2,1)', [A, live]);
  assert.deepEqual(await get(), beforeAPI);
});
await test('stale delete is rejected', 'authenticated', alice, async () => {
  await save();
  await deny('select public.delete_article($1,$2,1)', [A, live]);
  assert.ok(await read());
});
await test(
  'unpublish removes delivery but retains working draft and old slug reservations',
  'authenticated',
  alice,
  async () => {
    const a = await save(live, 1, false, { slug: 'new-slug' });
    const unpublished = (
      await db.query('select * from public.unpublish_article($1,$2,$3)', [
        A,
        live,
        a.revision,
      ])
    ).rows[0];
    assert.equal((await get()).length, 0);
    assert.equal(unpublished.content, '<p>Draft B</p>');
    await save(live, unpublished.revision, true, { slug: 'new-slug' });
    assert.equal((await get())[0].id, live);
    assert.equal((await get('new-slug'))[0].id, live);
  },
);
await test(
  'draft slug changes cannot alter live links or expose draft links',
  'authenticated',
  alice,
  async () => {
    await save(live, 1, false, { slug: 'draft-link' });
    assert.deepEqual(await get(), beforeAPI);
    assert.equal((await get('draft-link')).length, 0);
  },
);
await test(
  'published slug changes preserve old links and return canonical slug',
  'authenticated',
  alice,
  async () => {
    await save(live, 1, true, { slug: 'new-link' });
    assert.equal((await get())[0].slug, 'new-link');
    assert.equal((await get('new-link'))[0].id, live);
    assert.equal(
      (
        await db.query(
          "select * from public.list_published_articles('company-a')",
        )
      ).rows.length,
      1,
    );
  },
);
await test(
  'old published slugs cannot be claimed by another draft',
  'authenticated',
  alice,
  async () => {
    await save(live, 1, true, { slug: 'new-link' });
    await deny(
      'select * from public.save_article_draft($1,null,null,$2::jsonb,false)',
      [A, JSON.stringify(fields({ slug: 'original' }))],
    );
  },
);
await test(
  'category renaming cannot leak into existing publication',
  'authenticated',
  alice,
  async () => {
    await db.query('update public.categories set name=$1 where id=$2', [
      'New category',
      cat,
    ]);
    assert.equal((await get())[0].category, 'Original category');
    await save(live, 1, true);
    assert.equal((await get())[0].category, 'New category');
  },
);
await test(
  'draft category reassignment/deletion leaves published category unchanged',
  'authenticated',
  alice,
  async () => {
    await save(live, 1, false, { category_id: null });
    await db.query('delete from public.categories where id=$1', [cat]);
    assert.equal((await get())[0].category, 'Original category');
  },
);
await test(
  'publishing private media fails atomically without replacing old content',
  'authenticated',
  alice,
  async () => {
    const a = await save(live, 1, false, {
      content: '<img src="cms-private/secret">',
    });
    await deny(
      'select * from public.save_article_draft($1,$2,$3,$4::jsonb,true)',
      [
        A,
        live,
        a.revision,
        JSON.stringify(fields({ content: '<img src="cms-private/secret">' })),
      ],
    );
    assert.deepEqual(await get(), beforeAPI);
    assert.equal((await read()).revision, a.revision);
  },
);
await test(
  'cross-company category reference fails in RPC',
  'authenticated',
  alice,
  async () =>
    deny('select * from public.save_article_draft($1,$2,1,$3::jsonb,false)', [
      A,
      live,
      JSON.stringify(fields({ category_id: otherCat })),
    ]),
);
await test('anonymous cannot call mutation RPCs', 'anon', null, async () => {
  await deny(
    'select * from public.save_article_draft($1,$2,1,$3::jsonb,true)',
    [A, live, JSON.stringify(fields())],
  );
  await deny('select * from public.unpublish_article($1,$2,1)', [A, live]);
  await deny('select public.delete_article($1,$2,1)', [A, live]);
});
await test(
  'anonymous cannot read snapshot, alias or working tables directly',
  'anon',
  null,
  async () => {
    for (const table of [
      'articles',
      'article_publications',
      'article_public_slugs',
    ])
      await deny(`select * from public.${table}`);
  },
);
for (const [user, own, other, id] of [
  [alice, A, B, foreign],
  [bob, B, A, live],
]) {
  await test(
    `cross-company RPC writes, unpublishing and deletion denied (${user})`,
    'authenticated',
    user,
    async () => {
      await deny(
        'select * from public.save_article_draft($1,$2,1,$3::jsonb,true)',
        [other, id, JSON.stringify(fields())],
      );
      await deny(
        'select * from public.save_article_draft($1,$2,1,$3::jsonb,false)',
        [own, id, JSON.stringify(fields())],
      );
      await deny(
        'select * from public.save_article_draft($1,null,null,$2::jsonb,false)',
        [other, JSON.stringify(fields())],
      );
      await deny('select * from public.unpublish_article($1,$2,1)', [
        other,
        id,
      ]);
      await deny('select public.delete_article($1,$2,1)', [other, id]);
    },
  );
  await test(
    `cross-company private snapshots and aliases hidden (${user})`,
    'authenticated',
    user,
    async () => {
      for (const table of [
        'articles',
        'article_publications',
        'article_public_slugs',
      ])
        assert.equal(
          (
            await db.query(
              `select * from public.${table} where workspace_id=$1`,
              [other],
            )
          ).rows.length,
          0,
        );
    },
  );
}
await test(
  'legacy/direct writes cannot bypass stale checks or publication boundary',
  'authenticated',
  alice,
  async () => {
    await deny('update public.articles set title=$1 where id=$2', [
      'Unexpected',
      live,
    ]);
    await deny('delete from public.articles where id=$1', [live]);
    await deny(
      "insert into public.articles(workspace_id,title,slug,author) values($1,'Bad','bad','Bad')",
      [A],
    );
    await deny(
      'update public.article_publications set title=$1 where article_id=$2',
      ['Unexpected', live],
    );
    await deny('delete from public.article_public_slugs where article_id=$1', [
      live,
    ]);
  },
);
await test(
  'public content remains readable across workspaces through delivery only',
  'authenticated',
  bob,
  async () => {
    assert.deepEqual(await get(), beforeAPI);
    assert.equal((await get('original', 'company-b'))[0].id, foreign);
  },
);
await test(
  'delete removes snapshot and aliases with the correct revision',
  'authenticated',
  alice,
  async () => {
    await db.query('select public.delete_article($1,$2,1)', [A, live]);
    assert.equal((await get()).length, 0);
    assert.equal(
      (
        await db.query(
          'select * from public.article_public_slugs where article_id=$1',
          [live],
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'published media cannot be overwritten or deleted through CMS credentials',
  'authenticated',
  alice,
  async () => {
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='cms-public' returning id",
        )
      ).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query(
          "update storage.objects set name='changed' where bucket_id='cms-public' returning id",
        )
      ).rows.length,
      0,
    );
  },
);
await test(
  'own private media deletable, foreign private media protected',
  'authenticated',
  alice,
  async () => {
    assert.equal(
      (
        await db.query(
          "delete from storage.objects where bucket_id='cms-private' returning name",
        )
      ).rows.length,
      1,
    );
  },
);
await test(
  'anonymous and foreign private media remain invisible',
  'anon',
  null,
  async () =>
    assert.equal(
      (await db.query('select * from storage.objects')).rows.length,
      0,
    ),
);
await test(
  'public pagination and unknown workspace behavior unchanged',
  'anon',
  null,
  async () => {
    assert.equal(
      (
        await db.query(
          "select * from public.list_published_articles('company-a',20,1)",
        )
      ).rows.length,
      0,
    );
    assert.equal((await get('original', 'unknown')).length, 0);
  },
);
await test(
  'history backfills existing articles without rewriting them',
  'authenticated',
  alice,
  async () => {
    const rows = (
      await db.query(
        'select * from public.article_revisions where article_id=$1',
        [live],
      )
    ).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].snapshot.title, 'Version A');
    assert.equal(rows[0].saved_by, null);
  },
);
await test(
  'history captures each save and records the authenticated identity',
  'authenticated',
  alice,
  async () => {
    await save();
    await save(live, 2, true, { title: 'Version C' });
    const rows = (
      await db.query(
        'select * from public.article_revisions where article_id=$1 order by revision',
        [live],
      )
    ).rows;
    assert.equal(rows.length, 3);
    assert.equal(rows[1].saved_by, alice);
    assert.equal(rows[1].action, 'draft');
    assert.equal(rows[2].action, 'publish');
    assert.equal(rows[2].snapshot.title, 'Version C');
  },
);
await test(
  'restore creates a new draft and preserves the current publication',
  'authenticated',
  alice,
  async () => {
    await save(live, 1, true, { title: 'Version B' });
    const restored = (
      await db.query(
        'select * from public.restore_article_revision($1,$2,1,2)',
        [A, live],
      )
    ).rows[0];
    assert.equal(restored.title, 'Version A');
    assert.equal(Number(restored.revision), 3);
    assert.equal((await get())[0].title, 'Version B');
    assert.equal(
      (
        await db.query(
          'select * from public.article_revisions where article_id=$1',
          [live],
        )
      ).rows.length,
      3,
    );
  },
);
await test(
  'stale restore fails without appending history',
  'authenticated',
  alice,
  async () => {
    await save();
    await deny('select * from public.restore_article_revision($1,$2,1,1)', [
      A,
      live,
    ]);
    assert.equal((await read()).title, 'Version B');
    assert.equal(
      (
        await db.query(
          'select * from public.article_revisions where article_id=$1',
          [live],
        )
      ).rows.length,
      2,
    );
  },
);
await test(
  'restoring a removed category succeeds as uncategorized',
  'authenticated',
  alice,
  async () => {
    await save(live, 1, false, { category_id: null });
    await db.query('delete from public.categories where id=$1', [cat]);
    const restored = (
      await db.query(
        'select * from public.restore_article_revision($1,$2,1,2)',
        [A, live],
      )
    ).rows[0];
    assert.equal(restored.category_id, null);
    assert.equal((await get())[0].category, 'Original category');
  },
);
await test(
  'history cannot be forged or deleted by members',
  'authenticated',
  alice,
  async () => {
    await deny(
      "update public.article_revisions set snapshot='{}'::jsonb where article_id=$1",
      [live],
    );
    await deny('delete from public.article_revisions where article_id=$1', [
      live,
    ]);
    await deny(
      "insert into public.article_revisions(workspace_id,article_id,revision,snapshot,action) values($1,$2,99,'{}','draft')",
      [A, live],
    );
  },
);
await test(
  'history is private and restores cannot cross workspaces',
  'authenticated',
  bob,
  async () => {
    assert.equal(
      (
        await db.query(
          'select * from public.article_revisions where workspace_id=$1',
          [A],
        )
      ).rows.length,
      0,
    );
    await deny('select * from public.restore_article_revision($1,$2,1,1)', [
      A,
      live,
    ]);
    await deny('select * from public.restore_article_revision($1,$2,1,1)', [
      B,
      live,
    ]);
  },
);
await test(
  'anonymous cannot read history or restore revisions',
  'anon',
  null,
  async () => {
    await deny('select * from public.article_revisions');
    await deny('select * from public.restore_article_revision($1,$2,1,1)', [
      A,
      live,
    ]);
  },
);
await test(
  'article deletion removes associated history',
  'authenticated',
  alice,
  async () => {
    await db.query('select public.delete_article($1,$2,1)', [A, live]);
    assert.equal(
      (
        await db.query(
          'select * from public.article_revisions where article_id=$1',
          [live],
        )
      ).rows.length,
      0,
    );
  },
);
await templateChecks({
  db,
  test,
  deny,
  A,
  B,
  alice,
  bob,
  save,
  get,
  beforeAPI,
});
await knowledgeBaseChecks({
  db,
  test,
  deny,
  A,
  B,
  alice,
  bob,
  save,
  get,
  beforeAPI,
  live,
  draft,
});
await db.close();
console.log(
  `\n${passed} publication-upgrade checks passed against embedded PostgreSQL.`,
);
