import { useEffect, useRef } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import CharacterCount from '@tiptap/extension-character-count'
import Placeholder from '@tiptap/extension-placeholder'

interface Props {
  chapterId: string
  chapterNumber: number
  title: string
  initialDoc: unknown | null
  status: string
  error: string
  focusMode: boolean
  onTitle: (title: string) => void
  onChange: (doc: unknown, words: number) => void
  onToggleFocus: () => void
}

export default function Editor({
  chapterId,
  chapterNumber,
  title,
  initialDoc,
  status,
  error,
  focusMode,
  onTitle,
  onChange,
  onToggleFocus
}: Props): React.JSX.Element {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  const editor = useEditor(
    {
      extensions: [
        StarterKit,
        CharacterCount,
        Placeholder.configure({ placeholder: 'Begin the chapter…' })
      ],
      content: (initialDoc as object | null) ?? '',
      onUpdate: ({ editor }) => {
        onChangeRef.current(editor.getJSON(), editor.storage.characterCount.words())
      }
    },
    [chapterId]
  )

  const ui = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      h1: e?.isActive('heading', { level: 1 }) ?? false,
      h2: e?.isActive('heading', { level: 2 }) ?? false,
      quote: e?.isActive('blockquote') ?? false,
      words: e?.storage.characterCount.words() ?? 0
    })
  })

  if (!editor) return <div className="editor-loading" />

  const tool = (
    label: React.ReactNode,
    name: string,
    active: boolean,
    run: () => void
  ): React.JSX.Element => (
    <button
      className="dock-btn"
      aria-pressed={active}
      aria-label={name}
      title={name}
      // Keep the caret in the manuscript when a tool is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  )

  return (
    <div className="editor-wrap">
      <div className="page-scroll">
        <article className="sheet">
          <header className="sheet-head">
            <p className="eyebrow">Chapter {chapterNumber}</p>
            <input
              className="chapter-title"
              value={title}
              aria-label="Chapter title"
              placeholder="Untitled chapter"
              onChange={(e) => onTitle(e.target.value)}
            />
          </header>
          <EditorContent editor={editor} className="editor-content" />
        </article>
      </div>

      <div className="dock" role="toolbar" aria-label="Formatting">
        {tool(<b>B</b>, 'Bold (Ctrl+B)', ui.bold, () => editor.chain().focus().toggleBold().run())}
        {tool(<i>I</i>, 'Italic (Ctrl+I)', ui.italic, () =>
          editor.chain().focus().toggleItalic().run()
        )}
        <span className="dock-sep" aria-hidden />
        {tool('H1', 'Large heading', ui.h1, () =>
          editor.chain().focus().toggleHeading({ level: 1 }).run()
        )}
        {tool('H2', 'Small heading', ui.h2, () =>
          editor.chain().focus().toggleHeading({ level: 2 }).run()
        )}
        {tool('“”', 'Block quote', ui.quote, () => editor.chain().focus().toggleBlockquote().run())}
        {tool('***', 'Scene break', false, () => editor.chain().focus().setHorizontalRule().run())}
        <span className="dock-sep" aria-hidden />
        <span className="dock-stat" aria-live="polite">
          <span className="num">{ui.words.toLocaleString()}</span> words
        </span>
        <span className={`dock-status${error ? ' is-error' : ''}`} aria-live="polite">
          {error || status}
        </span>
        <span className="dock-sep" aria-hidden />
        <button
          className="dock-btn"
          aria-pressed={focusMode}
          aria-label="Hide the chapter list (Ctrl+\)"
          title="Hide the chapter list (Ctrl+\)"
          onClick={onToggleFocus}
        >
          {focusMode ? 'Show list' : 'Focus'}
        </button>
      </div>
    </div>
  )
}
