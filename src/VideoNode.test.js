import { expect, it } from 'vitest';
import { Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import VideoNode from './VideoNode';
import { sanitize } from './content';
it('retains safe video content through an editor round trip', () => {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit, VideoNode],
    content: sanitize(
      '<p>Instructions</p><video controls><source src="https://example.com/step.webm" type="video/webm"></video>',
    ),
  });
  try {
    expect(editor.getJSON().content.some((node) => node.type === 'video')).toBe(
      true,
    );
    const saved = sanitize(editor.getHTML());
    editor.commands.setContent(saved);
    expect(editor.getHTML()).toContain('https://example.com/step.webm');
    expect(editor.getHTML()).toContain('controls');
    expect(editor.getHTML()).not.toContain('autoplay');
  } finally {
    editor.destroy();
  }
});
