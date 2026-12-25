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
      run: chain => chain.toggleBulletList(),
    },
    {
      label: 'Numbered list',
      icon: ListOrdered,
      run: chain => chain.toggleOrderedList(),
    },
    {
      label: 'Quote',
      icon: Quote,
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

function renderMenu() {
  let root, unmount, props;
  let selected = 0;

  function draw() {
    root.render(
      <div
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

        {!props.items.length && (
          <p role="status">No matching blocks</p>
        )}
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
      unmount?.();

      // The editor can be destroyed during a React commit.
      const previous = root;

      queueMicrotask(() => previous?.unmount());

      props = null;
    },
  };
}

const SlashCommand = Extension.create({
  name: 'slashCommand',

  priority: 110,

  addProseMirrorPlugins() {
    const blocks = blockItems(this.options);

    return [
      Suggestion({
        editor: this.editor,

        pluginKey: new PluginKey('slashCommand'),

        char: '/',

        startOfLine: true,

        allowSpaces: true,

        allow: ({ state, range }) => {
          const { $from, empty } = state.selection;

          // Require the entire paragraph to contain only the slash query.
          return (
            empty &&
            $from.parent.type.name === 'paragraph' &&
            range.from === $from.start() &&
            range.to === $from.end()
          );
        },

        items: ({ query }) =>
          blocks.filter(item =>
            item.label
              .toLowerCase()
              .includes(query.toLowerCase())
          ),

        command: ({ editor, range, props: item }) => {
          const chain = editor
            .chain()
            .focus()
            .deleteRange(range);

          if (item.run) item.run(chain);

          chain.run();

          item.open?.();
        },

        render: renderMenu,
      }),
    ];
  },
});

export default SlashCommand;