import assert from 'node:assert/strict';
export async function knowledgeBaseChecks({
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
}) {
  const config = {
    name: 'Help center',
    sections: [{ id: 'hero', type: 'hero', enabled: true }],
    heading: 'Published heading',
  };
  const site = async (slug = 'company-a') =>
    (await db.query('select public.kb_get_site($1) value', [slug])).rows[0]
      .value;
  const write = async (
    revision = 0,
    action = 'publish',
    changes = {},
    workspace = A,
  ) =>
    (
      await db.query('select * from public.kb_save_website($1,$2,$3,$4)', [
        workspace,
        revision,
        JSON.stringify({ ...config, ...changes }),
        action,
      ])
    ).rows[0];
  const list = async (query = '', slug = 'company-a') =>
    (
      await db.query('select public.kb_list_articles($1,$2) value', [
        slug,
        query,
      ])
    ).rows[0].value;
  const event = async (
    kind = 'view',
    id = live,
    session = '50000000-0000-0000-0000-000000000001',
    query = '',
  ) =>
    (
      await db.query('select public.kb_record_event($1,$2,$3,$4,$5) value', [
        'company-a',
        session,
        kind,
        id,
        query,
      ])
    ).rows[0].value;
  await test(
    'KB migration leaves legacy delivery unchanged',
    'anon',
    null,
    async () => assert.deepEqual(await get(), beforeAPI),
  );
  await test(
    'unpublished websites are absent publicly',
    'anon',
    null,
    async () => {
      assert.equal(await site(), null);
      assert.equal((await list()).total, 0);
    },
  );
  await test(
    'editors cannot manage website settings or domains',
    'authenticated',
    alice,
    async () => {
      await deny('select public.kb_save_website($1,0,$2,$3)', [
        A,
        JSON.stringify(config),
        'publish',
      ]);
      await deny('select public.kb_request_domain($1,$2)', [
        A,
        'help.example.com',
      ]);
      await deny('select public.kb_analytics($1)', [A]);
    },
  );
  await db.query(
    "update public.workspace_members set role='admin' where workspace_id=$1 and user_id=$2",
    [A, alice],
  );
  await test(
    'admin saves draft without publishing articles or website',
    'authenticated',
    alice,
    async () => {
      const s = await write(0, 'draft');
      assert.equal(s.published, null);
      assert.equal(await site(), null);
      assert.deepEqual(await get(), beforeAPI);
    },
  );
  await test(
    'admin publication is isolated from later design drafts',
    'authenticated',
    alice,
    async () => {
      await write();
      await write(1, 'draft', { heading: 'Secret new heading' });
      assert.equal((await site()).config.heading, 'Published heading');
      await write(2, 'publish', { heading: 'Now live' });
      assert.equal((await site()).config.heading, 'Now live');
    },
  );
  await test(
    'stale website save and unpublish fail safely',
    'authenticated',
    alice,
    async () => {
      await write();
      await deny('select public.kb_save_website($1,0,$2,$3)', [
        A,
        JSON.stringify(config),
        'publish',
      ]);
      await deny('select public.kb_save_website($1,0,$2,$3)', [
        A,
        JSON.stringify(config),
        'unpublish',
      ]);
    },
  );
  await test(
    'unpublish hides KB but preserves headless delivery',
    'authenticated',
    alice,
    async () => {
      await write();
      await write(1, 'unpublish');
      assert.equal(await site(), null);
      assert.equal((await list()).total, 0);
      assert.deepEqual(await get(), beforeAPI);
    },
  );
  await test(
    'cross-workspace admins cannot read or mutate drafts, metrics, domains',
    'authenticated',
    alice,
    async () => {
      await deny('select public.kb_save_website($1,0,$2,$3)', [
        B,
        JSON.stringify(config),
        'publish',
      ]);
      await deny('select public.kb_request_domain($1,$2)', [
        B,
        'foreign.example.com',
      ]);
      assert.equal(
        (
          await db.query(
            'select * from public.kb_websites where workspace_id=$1',
            [B],
          )
        ).rows.length,
        0,
      );
      await deny('select public.kb_analytics($1)', [B]);
    },
  );
  await test(
    'invalid configuration is rejected transactionally',
    'authenticated',
    alice,
    async () => {
      await deny('select public.kb_save_website($1,0,$2,$3)', [
        A,
        '{}',
        'publish',
      ]);
      await deny('select public.kb_save_website($1,0,$2,$3)', [
        A,
        JSON.stringify(config),
        'invalid',
      ]);
      await deny('select public.kb_save_website($1,null,$2,$3)', [
        A,
        JSON.stringify(config),
        'draft',
      ]);
    },
  );
  await test(
    'domain requests cannot self-verify',
    'authenticated',
    alice,
    async () => {
      const d = (
        await db.query('select * from public.kb_request_domain($1,$2)', [
          A,
          'help.example.com',
        ])
      ).rows[0];
      assert.equal(d.status, 'pending');
      await deny(
        "update public.kb_domains set status='verified',verified_at=now() where workspace_id=$1",
        [A],
      );
      assert.equal(
        (
          await db.query(
            "select public.kb_resolve_domain('help.example.com') value",
          )
        ).rows[0].value,
        null,
      );
    },
  );
  // Publish as the owner for public endpoint tests. No content is automatically published.
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    alice,
  ]);
  await write();
  await test(
    'anonymous users cannot access raw drafts or metrics',
    'anon',
    null,
    async () => {
      for (const table of ['kb_websites', 'kb_domains', 'kb_daily_metrics'])
        await deny(`select * from public.${table}`);
      await deny('select public.kb_save_website($1,1,$2,$3)', [
        A,
        JSON.stringify(config),
        'publish',
      ]);
      await deny('select * from cms_private.kb_event_limits');
    },
  );
  await test(
    'KB lists published current-workspace content only',
    'anon',
    null,
    async () => {
      const result = await list();
      assert.equal(result.total, 1);
      assert.equal(result.items[0].id, live);
      assert.equal((await list('Secret')).total, 0);
      assert.equal((await list('', 'company-b')).total, 0);
      const missing = (
        await db.query(
          "select public.kb_get_article('company-a','draft') value",
        )
      ).rows[0].value;
      assert.equal(missing, null);
    },
  );
  await test(
    'full-text search matches published title summary category and body',
    'anon',
    null,
    async () => {
      for (const term of ['Version', 'summary', 'category', 'Live'])
        assert.equal((await list(term)).total, 1);
      assert.equal((await list('doesnotexist')).total, 0);
    },
  );
  await test(
    'tags are revisioned and searchable only on explicit publication',
    'authenticated',
    alice,
    async () => {
      await save(live, 1, false, { tags: ['integration'] });
      assert.equal((await list('integration')).total, 0);
      await save(live, 2, true, { tags: ['integration'] });
      assert.equal((await list('integration')).total, 1);
      const history = (
        await db.query(
          'select snapshot from public.article_revisions where article_id=$1 and revision=3',
          [live],
        )
      ).rows[0].snapshot;
      assert.deepEqual(history.tags, ['integration']);
    },
  );
  await test(
    'public analytics validates publications and deduplicates votes',
    'anon',
    null,
    async () => {
      assert.equal(await event('view', draft), false);
      assert.equal(await event(), true);
      assert.equal(await event(), false);
      assert.equal(await event('helpful'), true);
      assert.equal(await event('unhelpful'), false);
    },
  );
  await test(
    'search outcomes are calculated by the server',
    'anon',
    null,
    async () => {
      assert.equal(await event('search', null, undefined, 'noresults'), true);
    },
  );
  await test(
    'analytics redact email and numeric terms',
    'postgres',
    alice,
    async () => {
      await event('search', null, undefined, 'person@example.com 12345');
      const rows = (
        await db.query(
          "select dimension from public.kb_daily_metrics where workspace_id=$1 and kind='empty_search'",
          [A],
        )
      ).rows;
      assert.deepEqual(
        rows.map((r) => r.dimension),
        ['[redacted] #'],
      );
    },
  );
  await test(
    'workspace rate cap applies even with rotating visitor sessions',
    'postgres',
    alice,
    async () => {
      await db.query(
        "insert into cms_private.kb_event_limits values($1,current_date,'all',20000)",
        [A],
      );
      assert.equal(await event(), false);
    },
  );
  await test(
    'domain resolution needs both operator verification and published site',
    'postgres',
    alice,
    async () => {
      await db.query("select public.kb_request_domain($1,'help.example.com')", [
        A,
      ]);
      await db.query(
        "update public.kb_domains set status='verified',verified_at=now() where workspace_id=$1",
        [A],
      );
      assert.equal(
        (
          await db.query(
            "select public.kb_resolve_domain('help.example.com') value",
          )
        ).rows[0].value,
        'company-a',
      );
      await write(1, 'unpublish');
      assert.equal(
        (
          await db.query(
            "select public.kb_resolve_domain('help.example.com') value",
          )
        ).rows[0].value,
        null,
      );
    },
  );
  await test(
    'old article clients preserve tags and old history restores empty tags',
    'authenticated',
    alice,
    async () => {
      await save(live, 1, false, { tags: ['integration'] });
      await save(live, 2, false);
      assert.deepEqual(
        (await db.query('select tags from public.articles where id=$1', [live]))
          .rows[0].tags,
        ['integration'],
      );
      await db.query('select public.restore_article_revision($1,$2,1,3)', [
        A,
        live,
      ]);
      assert.deepEqual(
        (await db.query('select tags from public.articles where id=$1', [live]))
          .rows[0].tags,
        [],
      );
    },
  );
  await test(
    'malformed tags are rejected without changing article or publication',
    'authenticated',
    alice,
    async () => {
      for (const tags of [[null], [''], Array(21).fill('tag'), [123]])
        await deny('select public.save_article_draft($1,$2,1,$3,true)', [
          A,
          live,
          JSON.stringify({
            title: 'Bad',
            slug: 'original',
            author: 'Author',
            tags,
          }),
        ]);
      assert.deepEqual(await get(), beforeAPI);
    },
  );
  await test(
    'public rankings require actual views or feedback',
    'anon',
    null,
    async () => {
      assert.equal(
        (
          await db.query(
            "select public.kb_list_articles('company-a','','','helpful') value",
          )
        ).rows[0].value.total,
        0,
      );
      await event('helpful');
      assert.equal(
        (
          await db.query(
            "select public.kb_list_articles('company-a','','','helpful') value",
          )
        ).rows[0].value.items[0].id,
        live,
      );
    },
  );
  await test(
    'workspace per-minute limit also rejects rotating sessions',
    'postgres',
    alice,
    async () => {
      await db.query(
        "insert into cms_private.kb_event_limits values($1,current_date,'minute:' || to_char(clock_timestamp(),'HH24MI'),300)",
        [A],
      );
      assert.equal(await event(), false);
    },
  );
  await test(
    'admin RLS hides populated foreign website domain and analytics rows',
    'postgres',
    alice,
    async () => {
      await db.query(
        'insert into public.kb_websites(workspace_id,draft) values($1,$2)',
        [B, JSON.stringify(config)],
      );
      await db.query(
        "insert into public.kb_domains(workspace_id,hostname) values($1,'foreign.example.com')",
        [B],
      );
      await db.query(
        "insert into public.kb_daily_metrics(workspace_id,kind,dimension) values($1,'view','foreign')",
        [B],
      );
      await db.exec('set local role authenticated');
      for (const table of ['kb_websites', 'kb_domains', 'kb_daily_metrics'])
        assert.equal(
          (
            await db.query(
              `select * from public.${table} where workspace_id=$1`,
              [B],
            )
          ).rows.length,
          0,
        );
      await deny(
        'update public.kb_websites set published=draft where workspace_id=$1',
        [A],
      );
    },
  );
}
