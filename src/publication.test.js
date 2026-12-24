import { beforeEach, expect, it } from 'vitest';
import { repository, sampleWorkspace, publishedItem, publishedList } from './data';
const repo=repository(true);const workspace=sampleWorkspace.id;
beforeEach(()=>localStorage.clear());
const original=async()=>(await repo.load(workspace)).articles.find(a=>a.id==='sample-1');
it('freezes all public fields including category during draft changes',async()=>{
  const a=await original();const publicA=await publishedItem(sampleWorkspace.slug,a.slug);
  await repo.saveCategory({id:a.category_id,workspace_id:workspace,name:'Unpublished category name'});
  const draft=await repo.save({...a,title:'B',author:'B author',summary:'B summary',slug:'new-slug',content:'<p>B</p>'});
  expect(await publishedItem(sampleWorkspace.slug,a.slug)).toEqual(publicA);
  expect(await publishedItem(sampleWorkspace.slug,'new-slug')).toBeUndefined();
  await repo.save(draft,'publish');
  const published=await publishedItem(sampleWorkspace.slug,a.slug);
  expect(published.title).toBe('B');expect(published.category).toBe('Unpublished category name');expect(published.slug).toBe('new-slug');
  expect((await publishedItem(sampleWorkspace.slug,'new-slug')).id).toBe(a.id);
  expect((await publishedList(sampleWorkspace.slug)).filter(p=>p.id===a.id)).toHaveLength(1);
});
it('rejects stale saves, publication, unpublication and deletion',async()=>{
  const a=await original();await repo.save({...a,title:'New working draft'});
  await expect(repo.save(a)).rejects.toThrow('STALE_EDIT');await expect(repo.save(a,'publish')).rejects.toThrow('STALE_EDIT');
  await expect(repo.unpublish(a)).rejects.toThrow('STALE_EDIT');await expect(repo.removeArticle(a.id,workspace,a.revision)).rejects.toThrow('STALE_EDIT');
});
it('protects public assets from removal',async()=>{
  await expect(repo.removeMedia({bucket:'cms-public',path:'any.png'})).rejects.toThrow('immutable');
});
it('keeps drafts independent of unpublish and retains original links on republish',async()=>{
  const a=await original();const draft=await repo.save({...a,slug:'new-link',content:'<p>New draft</p>'});
  const unpublished=await repo.unpublish(draft);expect(await publishedItem(sampleWorkspace.slug,a.slug)).toBeUndefined();expect(unpublished.content).toBe('<p>New draft</p>');
  await repo.save(unpublished,'publish');expect((await publishedItem(sampleWorkspace.slug,a.slug)).content).toBe('<p>New draft</p>');
});
