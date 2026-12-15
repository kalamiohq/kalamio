import StarterKit from '@tiptap/starter-kit';
import { Extension, textblockTypeInputRule } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { Mention } from '@tiptap/extension-mention';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import Youtube from '@tiptap/extension-youtube';
import { TextStyle } from '@tiptap/extension-text-style';
import ThemeAwareColor from './ThemeAwareColor';
import Dropcursor from '@tiptap/extension-dropcursor';
import { common, createLowlight } from 'lowlight';

import ImageWithCaption from './ImageWithCaption';
import FileAttachment from './FileAttachment';
import CodeBlockWithLanguage from './CodeBlockWithLanguage';
import EmbedNode from './EmbedNode';
import AiSuggestion from './AiSuggestion';

/**
 * getExtensions — Assembles and returns every Tiptap extension used by
 * the blog editor, fully configured and ready to pass to `useEditor()`.
 *
 * @param {{ mentionSuggestion?: object }} options
 * @returns {import('@tiptap/core').Extension[]}
 */
export function getExtensions({ mentionSuggestion } = {}) {
  return [
    // ── Core ────────────────────────────────────────────────────────────
    // v3's StarterKit also bundles Underline and Link, so Link is configured here instead of as a
    // separate extension. trailingNode is off: v2 never forced an empty paragraph at the end of the
    // doc, and turning it on would change what gets saved.
    StarterKit.configure({
      heading: {
       levels: [2, 3, 4],
    },
      codeBlock: false,    // Replaced by CodeBlockWithLanguage
      dropcursor: false,   // Replaced by standalone Dropcursor config below
      trailingNode: false,
      link: {
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer nofollow',
                    target: '_blank',
        },
      },
    }),

    // Keep the old H1 appearance on normalized H2 nodes without using an H1 tag.
    Extension.create({
      name: 'legacyHeadingAppearance',
      addGlobalAttributes() {
        return [{
          types: ['heading'],
          attributes: {
            legacyHeading: {
              default: null,
              parseHTML: (element) => element.getAttribute('data-legacy-heading') === 'true' ? true : null,
              renderHTML: (attrs) => attrs.level === 2 && attrs.legacyHeading
                ? { 'data-legacy-heading': 'true' }
                : {},
            },
          },
        }];
      },
    }),

    Extension.create({
      name: 'markdownHeadingShortcut',

      addInputRules() {
        return [
          textblockTypeInputRule({
            find: /^#\s$/,
            type: this.editor.schema.nodes.heading,
            getAttributes: { level: 2 },
          }),
        ];
      },
    }),

    // ── Text formatting
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    // ThemeAwareColor = the stock Color extension that drops pasted black/white so text follows the
    // light/dark theme instead of staying a pinned colour (there's no colour picker; colour only
    // ever arrives via paste). See extensions/ThemeAwareColor.
    ThemeAwareColor,
    TextStyle,

    // ── Images ──────────────────────────────────────────────────────────
    ImageWithCaption,

    // ── Tables ──────────────────────────────────────────────────────────
    Table.configure({ resizable: true }),
    TableRow,
    TableCell,
    TableHeader,

    // ── Mentions ────────────────────────────────────────────────────────
    Mention.configure({
      HTMLAttributes: { class: 'mention' },
      suggestion: mentionSuggestion,
    }),

    // ── Placeholder & character count ───────────────────────────────────
    Placeholder.configure({
      placeholder: "Let's write an awesome story",
    }),
    CharacterCount,

    // ── Media embeds ────────────────────────────────────────────────────
    Youtube.configure({
      inline: false,
      HTMLAttributes: { class: 'youtube-embed' },
    }),
    EmbedNode,

    // ── File attachments ────────────────────────────────────────────────
    FileAttachment,

    // ── AI assistant: inline review of a proposed change (decorations only) ──
    AiSuggestion,

    // ── Code blocks ─────────────────────────────────────────────────────
    CodeBlockWithLanguage.configure({
      lowlight: createLowlight(common),
    }),

    // ── Drag & drop ─────────────────────────────────────────────────────
    Dropcursor.configure({
      color: 'rgb(var(--c-brand))',
      width: 2,
    }),
  ];
}

export default getExtensions;
