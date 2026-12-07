import { RichTextEditor as MantineRte } from '@mantine/tiptap';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { useEditor, type JSONContent } from '@tiptap/react';
import { useEffect } from 'react';

/** StarterKit without the parts a short instruction does not need; links open in a new tab when read. */
const erweiterungen = (platzhalter?: string) => [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    link: {
      openOnClick: 'whenNotEditable',
      autolink: true,
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
    },
  }),
  ...(platzhalter ? [Placeholder.configure({ placeholder: platzhalter })] : []),
];

/**
 * Slim rich text editor (bold, italic, bullet/numbered list, link). Uncontrolled: `wert` is only the
 * start value, so give the component a stable `key`; `onChange` gets the TipTap document.
 */
export function RichTextEditor({
  wert,
  onChange,
  placeholder,
  ariaLabel,
}: Readonly<{
  wert: JSONContent;
  onChange: (doc: JSONContent) => void;
  placeholder?: string;
  ariaLabel?: string;
}>) {
  const editor = useEditor({
    extensions: erweiterungen(placeholder),
    content: wert,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { ...(ariaLabel ? { 'aria-label': ariaLabel } : {}) } },
    onUpdate: ({ editor: e }) => onChange(e.getJSON()),
  });
  return (
    <MantineRte
      editor={editor}
      styles={{
        control: { width: 42, height: 42 },
        content: { fontSize: 16 },
        toolbar: { flexWrap: 'wrap' },
      }}
    >
      <MantineRte.Toolbar sticky stickyOffset={60}>
        <MantineRte.ControlsGroup>
          <MantineRte.Bold aria-label="Fett" />
          <MantineRte.Italic aria-label="Kursiv" />
        </MantineRte.ControlsGroup>
        <MantineRte.ControlsGroup>
          <MantineRte.BulletList aria-label="Aufzählung" />
          <MantineRte.OrderedList aria-label="Nummerierung" />
        </MantineRte.ControlsGroup>
        <MantineRte.ControlsGroup>
          <MantineRte.Link aria-label="Link" />
          <MantineRte.Unlink aria-label="Link entfernen" />
        </MantineRte.ControlsGroup>
      </MantineRte.Toolbar>
      <MantineRte.Content />
    </MantineRte>
  );
}

/** Read-only rendering of a TipTap document (reading mode, previews); `schriftgroesse` in px. */
export function RichTextAnzeige({
  inhalt,
  schriftgroesse = 16,
}: Readonly<{ inhalt: JSONContent; schriftgroesse?: number }>) {
  const editor = useEditor({
    extensions: erweiterungen(),
    content: inhalt,
    editable: false,
    immediatelyRender: false,
  });
  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(inhalt)) {
      editor.commands.setContent(inhalt);
    }
  }, [editor, inhalt]);
  return (
    <MantineRte
      editor={editor}
      styles={{
        root: { border: 0, background: 'transparent' },
        content: { fontSize: schriftgroesse, background: 'transparent' },
      }}
    >
      <MantineRte.Content />
    </MantineRte>
  );
}
