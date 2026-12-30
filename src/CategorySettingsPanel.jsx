import { useState } from 'react';
import {
  categoryIcons,
  categoryPresentation,
  orderedCategoryArticles,
} from './categorySettings';
import CategoryIcon from './CategoryIcon';
export default function CategorySettings({
  categories,
  articles,
  config,
  onChange,
}) {
  const [selected, setSelected] = useState('');
  const category = categories.find((c) => c.name === selected) || categories[0];
  if (!category)
    return <p>Create a category in the CMS to customize its public card.</p>;
  const settings = categoryPresentation(category, config);
  const draft = config.categorySettings?.find(
    (c) => c.categoryName === category.name,
  );
  const items = orderedCategoryArticles(
    articles.filter((a) => a.category === category.name),
    settings.articleOrder,
  );
  function update(key, value) {
    onChange([
      ...(config.categorySettings || []).filter(
        (c) => c.categoryName !== category.name,
      ),
      { ...settings, categoryName: category.name, [key]: value },
    ]);
  }
  function move(index, direction) {
    const ids = items.map((a) => a.id);
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    update('articleOrder', ids);
  }
  return (
    <div className="wb-category-settings">
      <p>
        Customize public category cards and navigation. Save a draft or publish
        the website to apply these settings. Only published articles appear on
        the website.
      </p>
      <label>
        Category
        <select
          value={category.name}
          onChange={(e) => setSelected(e.target.value)}
        >
          {categories.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Display title
        <input
          maxLength={120}
          value={draft?.displayTitle ?? category.name}
          onChange={(e) => update('displayTitle', e.target.value)}
        />
      </label>
      <label>
        Description
        <textarea
          maxLength={600}
          value={settings.description}
          onChange={(e) => update('description', e.target.value)}
        />
      </label>
      <label>
        Icon
        <select
          value={settings.icon}
          onChange={(e) => update('icon', e.target.value)}
        >
          {Object.entries(categoryIcons).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <CategoryIcon name={settings.icon} />
      <label>
        Action button text
        <input
          maxLength={80}
          value={draft?.actionText ?? settings.actionText}
          onChange={(e) => update('actionText', e.target.value)}
        />
      </label>
      <label>
        Display order
        <input
          type="number"
          min={0}
          max={9999}
          value={settings.displayOrder}
          onChange={(e) => update('displayOrder', Number(e.target.value))}
        />
      </label>
      <label>
        Category layout type
        <select
          value={settings.layout}
          onChange={(e) => update('layout', e.target.value)}
        >
          <option value="articles">Article cards</option>
          <option value="steps">Integration steps</option>
          <option value="faq">FAQ accordion</option>
        </select>
      </label>
      <h3>Article or step ordering</h3>
      <p>
        Move published articles into the order customers should follow. New
        articles are appended by publication date.
      </p>
      <ol className="wb-category-order">
        {items.map((a, index) => (
          <li key={a.id}>
            <span>{a.title}</span>
            <button
              type="button"
              className="button"
              disabled={index === 0}
              onClick={() => move(index, -1)}
              aria-label={`Move ${a.title} up`}
            >
              Up
            </button>
            <button
              type="button"
              className="button"
              disabled={index === items.length - 1}
              onClick={() => move(index, 1)}
              aria-label={`Move ${a.title} down`}
            >
              Down
            </button>
          </li>
        ))}
      </ol>
      {!items.length && (
        <p>Publish an article in this category to configure its step order.</p>
      )}
    </div>
  );
}
