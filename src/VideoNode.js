import { Node } from '@tiptap/react';
import { safeVideoUrl } from './content';
export default Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { src: { default: null }, title: { default: '' } };
  },
  parseHTML() {
    return [
      {
        tag: 'video',
        getAttrs: (element) => {
          const src = safeVideoUrl(
            element.getAttribute('src') ||
              element.querySelector('source')?.getAttribute('src'),
          );
          return src
            ? { src, title: element.getAttribute('title') || '' }
            : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'video',
      {
        src: safeVideoUrl(HTMLAttributes.src),
        title: HTMLAttributes.title,
        controls: '',
        preload: 'none',
        playsinline: '',
      },
    ];
  },
});
