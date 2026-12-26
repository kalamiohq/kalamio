import { Extension } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import { Suggestion } from '@tiptap/suggestion';
import { createRoot } from 'react-dom/client';
import {
  Heading1,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Terminal,
  Minus,
  Image,
  Table,
  MonitorPlay,
} from 'lucide-react';

function blockItems({ openImage, openEmbed }) {
  return [
    {
      label: 'Heading',
      icon: Heading1,
      run: chain => chain.setHeading({ level: 1 }),
    },
    {
      label: 'Subheading',
      icon: Heading2,
      run: chain => chain.setHeading({ level: 2 }),
    },
    {
      label: 'Bulleted list',
      icon: List,
      activeType: 'bulletList',
      run: chain => chain.toggleBulletList(),
    },
    {
      label: 'Numbered list',
      icon: ListOrdered,
      activeType: 'orderedList',
      run: chain => chain.toggleOrderedList(),
    },
    {
      label: 'Quote',
      icon: Quote,
      activeType: 'blockquote',
      run: chain => chain.toggleBlockquote(),
    },
    {
      label: 'Code block',
      icon: Terminal,
      run: chain => chain.toggleCodeBlock(),
    },
    {
      label: 'Divider',
      icon: Minus,
      run: chain => chain.setHorizontalRule(),
    },
    {
      label: 'Image',
      icon: Image,
      open: openImage,
    },
    {
      label: 'Table',
      icon: Table,
      run: chain =>
        chain.insertTable({
          rows: 3,
          cols: 3,
          withHeaderRow: true,
        }),
    },
    {
      label: 'Embed',
      icon: MonitorPlay,
      open: openEmbed,
    },
  ];
}
let nextSlashMenuId = 0;
function isBlockActive(editor, activeType) {
  if (!activeType) return false;

  if (activeType !== 'bulletList' && activeType !== 'orderedList') {
    return editor.isActive(activeType);
  }

  // Only compare the nearest enclosing list.
  const { $from } = editor.state.selection;

  for (let depth = $from.depth; depth > 0; depth--) {
    const nodeType = $from.node(depth).type.name;

    if (nodeType === 'bulletList' || nodeType === 'orderedList') {
      return nodeType === activeType;
    }
  }

  return false;
}
function renderMenu() {
  let root, unmount, props, editorElement;
  let selected = 0;

  const listboxId = `slash-menu-${++nextSlashMenuId}`;

  const optionId = item =>
    `${listboxId}-${item.label.toLowerCase().replace(/\s+/g, '-')}`;

function draw() {
  const activeItem = props.items[selected];
  if (activeItem) {
    editorElement.setAttribute(
      'aria-activedescendant',
      optionId(activeItem)
    );
  } else {
    editorElement.removeAttribute('aria-activedescendant');
  }
  root.render(
    <div
      id={listboxId}
      className="slash-menu"
      role="listbox"
      aria-label="Insert block"
    >
      {props.items.map((item, index) => {
        const Icon = item.icon;
        return (
          <button
            type="button"
            role="option"
            key={item.label}
            id={optionId(item)}
            tabIndex={-1}
            aria-selected={selected === index}
            ref={node => {
              if (node && selected === index) {
                node.scrollIntoView?.({
                  block: 'nearest',
                });
              }
            }}
            onMouseDown={event => event.preventDefault()}
            onClick={() => props.command(item)}
          >
            <Icon size={18} aria-hidden="true" />
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

  function update(next) {
    props = next;
    selected = 0;
    draw();
  }

  return {
    onStart(next) {
      const container = document.createElement('div');

      container.className = 'slash-popup';

      editorElement = next.editor.view.dom;

      editorElement.setAttribute('aria-controls', listboxId);

      root = createRoot(container);
      unmount = next.mount(container);

      update(next);
    },

    onUpdate: update,

    onKeyDown({ event }) {
      const count = props?.items.length;

      if (!count || event.isComposing) return false;

      if (event.key === 'Enter') {
        props.command(props.items[selected]);
        return true;
      }

      if (
        event.key !== 'ArrowUp' &&
        event.key !== 'ArrowDown'
      ) {
        return false;
      }

      selected =
        (selected +
          (event.key === 'ArrowUp' ? -1 : 1) +
          count) %
        count;

      draw();

      return true;
    },

    onExit() {
      editorElement?.removeAttribute('aria-controls');
      editorElement?.removeAttribute('aria-activedescendant');

      unmount?.();

      // The editor can be destroyed during a React commit.
      const previous = root;

      queueMicrotask(() => previous?.unmount());

      props = null;
      editorElement = null;
    },
  };
}

const SlashCommand = Extension.create({
  name: 'slashCommand',

  priority: 110,

    addProseMirrorPlugins() {
    const blocks = blockItems(this.options);

    const getMatchingBlocks = query => {
      const normalizedQuery = query.toLowerCase();

      return blocks.filter(item =>
        item.label.toLowerCase().includes(normalizedQuery)
      );
    };

    return [
      Suggestion({
        editor: this.editor,

        pluginKey: new PluginKey('slashCommand'),

        char: '/',

        startOfLine: true,

        allowSpaces: true,

        allow: ({ state, range }) => {
          const { $from, empty } = state.selection;

          if (
            !empty ||
            $from.parent.type.name !== 'paragraph' ||
            range.from !== $from.start() ||
            range.to !== $from.end()
          ) {
            return false;
          }

          const query = state.doc.textBetween(range.from + 1, range.to);

          return getMatchingBlocks(query).length > 0;
        },

        items: ({ query }) => getMatchingBlocks(query),
        command: ({ editor, range, props: item }) => {
          const alreadyActive = isBlockActive(editor, item.activeType);

          const chain = editor
            .chain()
            .focus()
            .deleteRange(range);

          // Keep an existing matching block instead of toggling it off.
          if (item.run && !alreadyActive) {
            item.run(chain);
          }

          chain.run();

          item.open?.();
        },

        render: renderMenu,
      }),
    ];
  },
});

export default SlashCommand;