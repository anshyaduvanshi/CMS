import assert from 'node:assert/strict';

// Called with the existing PostgreSQL harness after every migration is applied.
export async function templateChecks({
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
}) {
  const insert = async (
    workspace,
    name = 'Team guide',
    content = '<p>Original template</p>',
  ) =>
    (
      await db.query(
        'insert into public.article_templates(workspace_id,name,description,content) values($1,$2,$3,$4) returning *',
        [workspace, name, 'Description', content],
      )
    ).rows[0];
  const templateA = await insert(A);
  const templateB = await insert(B);
  await test(
    'template upgrade leaves public delivery unchanged',
    'anon',
    null,
    async () => assert.deepEqual(await get(), beforeAPI),
  );
  await test(
    'anonymous cannot read or write templates',
    'anon',
    null,
    async () => {
      await deny('select * from public.article_templates');
      await deny(
        "insert into public.article_templates(workspace_id,name) values($1,'No access')",
        [A],
      );
      await deny('delete from public.article_templates');
    },
  );
  for (const [user, own, other, foreign] of [
    [alice, A, B, templateB],
    [bob, B, A, templateA],
  ]) {
    await test(
      `workspace editor can create, edit, copy and delete templates (${user})`,
      'authenticated',
      user,
      async () => {
        const t = await insert(own);
        const updated = (
          await db.query(
            "update public.article_templates set name='Updated',content='<p>Updated</p>' where id=$1 and workspace_id=$2 and revision=$3 returning *",
            [t.id, own, t.revision],
          )
        ).rows[0];
        assert.equal(Number(updated.revision), 2);
        assert.deepEqual(updated.created_at, t.created_at);
        const copy = await insert(
          own,
          updated.name + ' (copy)',
          updated.content,
        );
        assert.notEqual(copy.id, t.id);
        assert.equal(copy.content, updated.content);
        assert.equal(
          (
            await db.query(
              'delete from public.article_templates where id=$1 and workspace_id=$2 and revision=$3 returning id',
              [t.id, own, updated.revision],
            )
          ).rows.length,
          1,
        );
        assert.equal(
          (
            await db.query(
              'select * from public.article_templates where id=$1',
              [copy.id],
            )
          ).rows.length,
          1,
        );
      },
    );
    await test(
      `foreign templates cannot be read, inserted, edited or deleted (${user})`,
      'authenticated',
      user,
      async () => {
        assert.equal(
          (
            await db.query(
              'select * from public.article_templates where workspace_id=$1',
              [other],
            )
          ).rows.length,
          0,
        );
        await deny(
          "insert into public.article_templates(workspace_id,name) values($1,'Foreign')",
          [other],
        );
        assert.equal(
          (
            await db.query(
              "update public.article_templates set name='Foreign change' where id=$1 returning id",
              [foreign.id],
            )
          ).rows.length,
          0,
        );
        assert.equal(
          (
            await db.query(
              'delete from public.article_templates where id=$1 returning id',
              [foreign.id],
            )
          ).rows.length,
          0,
        );
      },
    );
  }
  await test(
    'workspace admin can manage templates using the same membership policies',
    'postgres',
    alice,
    async () => {
      await db.query(
        "update public.workspace_members set role='admin' where workspace_id=$1 and user_id=$2",
        [A, alice],
      );
      await db.exec('set local role authenticated');
      const t = await insert(A, 'Admin template');
      assert.equal(
        (
          await db.query(
            "update public.article_templates set name='Admin update' where id=$1 returning id",
            [t.id],
          )
        ).rows.length,
        1,
      );
      assert.equal(
        (
          await db.query(
            'delete from public.article_templates where id=$1 returning id',
            [t.id],
          )
        ).rows.length,
        1,
      );
    },
  );
  await test(
    'nonmember has no template access',
    'authenticated',
    '20000000-0000-0000-0000-000000000099',
    async () => {
      assert.equal(
        (await db.query('select * from public.article_templates')).rows.length,
        0,
      );
      await deny(
        "insert into public.article_templates(workspace_id,name) values($1,'No membership')",
        [A],
      );
    },
  );
  await test(
    'templates cannot move workspaces even for a member of both',
    'postgres',
    alice,
    async () => {
      await db.query(
        "insert into public.workspace_members(workspace_id,user_id,role) values($1,$2,'editor')",
        [B, alice],
      );
      await db.exec('set local role authenticated');
      await deny(
        'update public.article_templates set workspace_id=$1 where id=$2',
        [B, templateA.id],
      );
      await deny(
        'update public.article_templates set id=gen_random_uuid() where id=$1',
        [templateA.id],
      );
      await deny(
        'update public.article_templates set revision=99 where id=$1',
        [templateA.id],
      );
    },
  );
  await test(
    'stale template updates and deletes affect no rows',
    'authenticated',
    alice,
    async () => {
      const t = await insert(A);
      await db.query(
        "update public.article_templates set name='New version' where id=$1 and revision=1",
        [t.id],
      );
      assert.equal(
        (
          await db.query(
            "update public.article_templates set name='Stale' where id=$1 and revision=1 returning id",
            [t.id],
          )
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await db.query(
            'delete from public.article_templates where id=$1 and revision=1 returning id',
            [t.id],
          )
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await db.query(
            'select name from public.article_templates where id=$1',
            [t.id],
          )
        ).rows[0].name,
        'New version',
      );
    },
  );
  await test(
    'template constraints reject malformed and oversized records',
    'authenticated',
    alice,
    async () => {
      await deny(
        "insert into public.article_templates(workspace_id,name) values($1,'   ')",
        [A],
      );
      await deny(
        "insert into public.article_templates(workspace_id,name,description) values($1,'Large',repeat('x',501))",
        [A],
      );
      await deny(
        "insert into public.article_templates(workspace_id,name,content) values($1,'Large',repeat('x',1000001))",
        [A],
      );
      await deny(
        "insert into public.article_templates(workspace_id,name,revision) values($1,'Forged',99)",
        [A],
      );
    },
  );
  await test(
    'article copies stay draft and independent of template edits and deletion',
    'authenticated',
    alice,
    async () => {
      const t = await insert(A);
      const a = await save(null, null, false, {
        slug: 'template-copy',
        title: 'Copied guide',
        content: t.content,
        category_id: null,
      });
      assert.equal(a.status, 'draft');
      assert.equal((await get('template-copy')).length, 0);
      const historyBefore = (
        await db.query(
          'select * from public.article_revisions where article_id=$1',
          [a.id],
        )
      ).rows;
      await db.query(
        "update public.article_templates set content='<p>Future template</p>' where id=$1",
        [t.id],
      );
      await db.query('delete from public.article_templates where id=$1', [
        t.id,
      ]);
      assert.equal(
        (
          await db.query('select content from public.articles where id=$1', [
            a.id,
          ])
        ).rows[0].content,
        t.content,
      );
      assert.deepEqual(
        (
          await db.query(
            'select * from public.article_revisions where article_id=$1',
            [a.id],
          )
        ).rows,
        historyBefore,
      );
      assert.deepEqual(await get(), beforeAPI);
      await save(a.id, a.revision, true, {
        slug: a.slug,
        title: a.title,
        content: a.content,
        category_id: null,
      });
      assert.equal((await get('template-copy'))[0].content, t.content);
    },
  );
}
