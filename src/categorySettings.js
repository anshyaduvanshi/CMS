export const categoryIcons = {
  book: 'Book',
  rocket: 'Rocket',
  sync: 'Integration / sync',
  layers: 'Layers',
  card: 'Payment card',
  help: 'Question',
  wrench: 'Tools',
};
export function cleanCategorySettings(input) {
  const seen = new Set();
  return (Array.isArray(input) ? input : [])
    .filter((c) => {
      if (
        !c ||
        typeof c.categoryName !== 'string' ||
        !c.categoryName ||
        seen.has(c.categoryName)
      )
        return false;
      seen.add(c.categoryName);
      return true;
    })
    .slice(0, 200)
    .map((c) => ({
      categoryName: c.categoryName.slice(0, 80),
      displayTitle: String(c.displayTitle || '').slice(0, 120),
      description: String(c.description || '').slice(0, 600),
      icon: Object.hasOwn(categoryIcons, c.icon) ? c.icon : 'book',
      actionText: String(c.actionText || 'Explore articles').slice(0, 80),
      displayOrder: Math.max(
        0,
        Math.min(9999, Math.trunc(Number(c.displayOrder)) || 0),
      ),
      layout: ['articles', 'steps', 'faq'].includes(c.layout)
        ? c.layout
        : 'articles',
      articleOrder: [
        ...new Set(
          (Array.isArray(c.articleOrder) ? c.articleOrder : []).filter(
            (id) => typeof id === 'string' && id.length <= 80,
          ),
        ),
      ].slice(0, 500),
    }));
}
export function categoryPresentation(category, config = {}) {
  const settings = cleanCategorySettings(config.categorySettings).find(
    (c) => c.categoryName === category.name,
  );
  return {
    ...category,
    description: '',
    icon: 'book',
    actionText: 'Explore articles',
    displayOrder: 0,
    layout: 'articles',
    articleOrder: [],
    ...settings,
    displayTitle: settings?.displayTitle || category.name,
  };
}
export function presentedCategories(categories, config) {
  return categories
    .map((c) => categoryPresentation(c, config))
    .sort(
      (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name),
    );
}
export function orderedCategoryArticles(articles, order = []) {
  const positions = new Map(order.map((id, index) => [id, index]));
  return [...articles].sort(
    (a, b) =>
      (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity) ||
      new Date(a.published_at) - new Date(b.published_at) ||
      a.id.localeCompare(b.id),
  );
}
export async function loadCategoryArticles(api, slug, category, order) {
  const articles = [];
  for (let offset = 0; ; offset += 50) {
    const page = await api.list(slug, { category, limit: 50, offset });
    articles.push(...page.items);
    if (articles.length >= page.total || !page.items.length) break;
    if (offset >= 100000)
      throw new Error('This category is too large to load.');
  }
  return orderedCategoryArticles(articles, order);
}
