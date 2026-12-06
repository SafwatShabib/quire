import { Fragment } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import CharacterCount from '@tiptap/extension-character-count'
import Placeholder from '@tiptap/extension-placeholder'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import FontFamily from '@tiptap/extension-font-family'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import { BOOK_FONTS, getBookFont } from '../../../shared/fonts'
import { chapterToMarkdown, type DocNode } from '../../../shared/exportBuilders'
import type { TypographySettings, WatermarkSettings } from '../../../shared/types'
import { FontSize } from '../extensions/FontSize'
import { Illustration } from '../extensions/Illustration'
import { pickImageFile, readImageAsDataUrl } from '../utils/imageFile'
import { markdownToTipTap } from '../utils/markdown'

interface Props {
  chapterId: string
  chapterNumber: number
  title: string
  initialDoc: unknown | null
  status: string
  error: string
  focusMode: boolean
  typography?: TypographySettings
  watermark?: WatermarkSettings
  onTitle: (title: string) => void
  onChange: (doc: unknown, words: number) => void
  onToggleFocus: () => void
  onOpenDesign: () => void
}

const INLINE_SIZES = [
  '10px',
  '12px',
  '14px',
  '16px',
  '18px',
  '20px',
  '22px',
  '24px',
  '28px',
  '32px',
  '36px',
  '48px',
  '64px'
]

export default function Editor({
  chapterId,
  chapterNumber,
  title,
  initialDoc,
  status,
  error,
  focusMode,
  typography,
  watermark,
  onTitle,
  onChange,
  onToggleFocus,
  onOpenDesign
}: Props): React.JSX.Element {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  const [showMoreTools, setShowMoreTools] = useState(false)
  const [markdownMode, setMarkdownMode] = useState(false)
  const [mdText, setMdText] = useState('')
  const [mediaError, setMediaError] = useState('')

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          link: { openOnClick: false }
        }),
        CharacterCount,
        Placeholder.configure({ placeholder: 'Begin the chapter…' }),
        TextStyle,
        FontFamily,
        FontSize,
        Color,
        Highlight.configure({ multicolor: true }),
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Illustration
      ],
      content: (initialDoc as object | null) ?? '',
      editorProps: {
        handleDrop: (view, event) => {
          const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
            f.type.startsWith('image/')
          )
          if (files.length === 0) return false
          event.preventDefault()
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
          void (async () => {
            for (const file of files) {
              try {
                const src = await readImageAsDataUrl(file)
                if (view.isDestroyed) return
                const insertPos =
                  pos !== undefined && pos <= view.state.doc.content.size
                    ? pos
                    : view.state.selection.from
                view.dispatch(
                  view.state.tr.insert(
                    insertPos,
                    view.state.schema.nodes.image.create({ src, width: 'medium', align: 'center' })
                  )
                )
              } catch (e) {
                setMediaError((e as Error).message)
              }
            }
          })()
          return true
        },
        handlePaste: (view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
            f.type.startsWith('image/')
          )
          if (files.length === 0) return false
          event.preventDefault()
          void (async () => {
            for (const file of files) {
              try {
                const src = await readImageAsDataUrl(file)
                if (view.isDestroyed) return
                view.dispatch(
                  view.state.tr.replaceSelectionWith(
                    view.state.schema.nodes.image.create({ src, width: 'medium', align: 'center' })
                  )
                )
              } catch (e) {
                setMediaError((e as Error).message)
              }
            }
          })()
          return true
        }
      },
      onUpdate: ({ editor: ed }) => {
        onChangeRef.current(ed.getJSON(), ed.storage.characterCount.words())
      }
    },
    [chapterId]
  )

  const ui = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const ts = e?.getAttributes('textStyle') as
        { fontFamily?: string; fontSize?: string; color?: string } | undefined
      return {
        bold: e?.isActive('bold') ?? false,
        italic: e?.isActive('italic') ?? false,
        underline: e?.isActive('underline') ?? false,
        strike: e?.isActive('strike') ?? false,
        code: e?.isActive('code') ?? false,
        highlight: e?.isActive('highlight') ?? false,
        link: e?.isActive('link') ?? false,
        h1: e?.isActive('heading', { level: 1 }) ?? false,
        h2: e?.isActive('heading', { level: 2 }) ?? false,
        h3: e?.isActive('heading', { level: 3 }) ?? false,
        bulletList: e?.isActive('bulletList') ?? false,
        orderedList: e?.isActive('orderedList') ?? false,
        quote: e?.isActive('blockquote') ?? false,
        codeBlock: e?.isActive('codeBlock') ?? false,
        alignLeft: e?.isActive({ textAlign: 'left' }) ?? false,
        alignCenter: e?.isActive({ textAlign: 'center' }) ?? false,
        alignRight: e?.isActive({ textAlign: 'right' }) ?? false,
        alignJustify: e?.isActive({ textAlign: 'justify' }) ?? false,
        fontFamily: ts?.fontFamily ?? '',
        fontSize: ts?.fontSize ?? '',
        color: ts?.color ?? '',
        words: e?.storage.characterCount.words() ?? 0
      }
    }
  })

  useEffect(() => {
    if (!markdownMode || !editor || editor.isDestroyed) return
    const t = setTimeout(() => {
      const parsed = markdownToTipTap(mdText)
      editor.commands.setContent(parsed as object, { emitUpdate: true })
    }, 250)
    return () => clearTimeout(t)
  }, [markdownMode, mdText, editor])

  if (!editor) return <div className="editor-loading" />

  const insertIllustration = async (): Promise<void> => {
    setMediaError('')
    try {
      const file = await pickImageFile()
      if (!file) return
      const src = await readImageAsDataUrl(file)
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'image',
          attrs: { src, width: 'medium', align: 'center', caption: '' }
        })
        .run()
    } catch (e) {
      setMediaError((e as Error).message)
    }
  }

  const syncMarkdownToEditor = (raw: string): void => {
    if (!editor || editor.isDestroyed) return
    const parsed = markdownToTipTap(raw)
    editor.commands.setContent(parsed as object, { emitUpdate: true })
  }

  const toggleMarkdownMode = (): void => {
    if (!markdownMode) {
      const json = editor.getJSON() as DocNode
      setMdText(chapterToMarkdown(json.content))
      setMarkdownMode(true)
    } else {
      syncMarkdownToEditor(mdText)
      setMarkdownMode(false)
    }
  }

  const importMarkdownFile = (): void => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.md,.markdown,.txt,text/markdown,text/plain'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      const text = await file.text()
      if (markdownMode) {
        setMdText(text)
      } else {
        const parsed = markdownToTipTap(text)
        editor.commands.setContent(parsed as object, { emitUpdate: true })
      }
    }
    input.click()
  }

  const setLink = (): void => {
    if (ui.link) {
      editor.chain().focus().unsetLink().run()
      return
    }
    const url = window.prompt('Enter link URL (https://…):', 'https://')
    if (url && /^https?:\/\/|mailto:/i.test(url.trim())) {
      editor.chain().focus().setLink({ href: url.trim() }).run()
    }
  }

  const toggleBlockquoteSmart = (): void => {
    const { state } = editor
    const { selection } = state
    const { $from, $to } = selection
    const paragraph = $from.parent

    if (
      !editor.isActive('blockquote') &&
      selection instanceof TextSelection &&
      $from.sameParent($to) &&
      paragraph.type === state.schema.nodes.paragraph
    ) {
      let from = $from.parentOffset
      let to = $to.parentOffset
      const breaks: number[] = []
      paragraph.forEach((child, offset) => {
        if (child.type.name === 'hardBreak') breaks.push(offset)
      })

      if (selection.empty) {
        // A paragraph can contain several lines entered with Shift+Enter.
        from = ([...breaks].reverse().find((offset) => offset < from) ?? -1) + 1
        to = breaks.find((offset) => offset >= to) ?? paragraph.content.size
      }

      if (from > 0 || to < paragraph.content.size) {
        // The block boundaries replace any line breaks immediately beside the quote.
        const before = paragraph.content.cut(0, breaks.includes(from - 1) ? from - 1 : from)
        const after = paragraph.content.cut(breaks.includes(to) ? to + 1 : to)
        const quote = state.schema.nodes.blockquote.create(
          null,
          paragraph.copy(paragraph.content.cut(from, to))
        )
        const preceding = from > 0 ? [paragraph.copy(before)] : []
        const following = to < paragraph.content.size ? [paragraph.copy(after)] : []
        const replacement = Fragment.fromArray([...preceding, quote, ...following])
        const container = $from.node($from.depth - 1)
        const index = $from.index($from.depth - 1)

        if (container.canReplace(index, index + 1, replacement)) {
          const start = $from.before()
          const tr = state.tr.replaceWith(start, $from.after(), replacement)
          const quoteStart = start + (preceding[0]?.nodeSize ?? 0) + 2
          const anchor = quoteStart + selection.anchor - $from.start() - from
          const head = quoteStart + selection.head - $from.start() - from
          tr.setSelection(TextSelection.create(tr.doc, anchor, head))
          editor.view.dispatch(tr.scrollIntoView())
          editor.commands.focus()
          return
        }
      }
    }

    editor.chain().focus().toggleBlockquote().run()
  }

  const tool = (
    label: React.ReactNode,
    name: string,
    active: boolean,
    run: () => void
  ): React.JSX.Element => (
    <button
      type="button"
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

  const bookFont = getBookFont(typography?.font)
  const sheetStyle = {
    '--book-font': bookFont.cssFamily,
    '--book-size': `${typography?.fontSize ?? 19}px`,
    '--book-lh': String(typography?.lineHeight ?? 1.8)
  } as React.CSSProperties

  const widthClass = `width-${typography?.pageWidth ?? 'standard'}`
  const paraClass = typography?.paragraphStyle === 'block' ? 'is-block-para' : ''
  const wmSizeClass = `size-${watermark?.size ?? 'medium'}`

  return (
    <div className="editor-wrap">
      <div className="page-scroll">
        <article className={`sheet ${widthClass} ${paraClass}`} style={sheetStyle}>
          {watermark?.enabled && watermark.text.trim() && (
            <div className="sheet-watermark" aria-hidden>
              <span
                className={wmSizeClass}
                style={{
                  opacity: watermark.opacity ?? 0.12,
                  transform: `rotate(${watermark.angle ?? -45}deg)`,
                  color: watermark.color ?? '#4f5b66'
                }}
              >
                {watermark.text}
              </span>
            </div>
          )}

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

          {markdownMode ? (
            <div className="md-editor-pane">
              <div className="md-editor-bar">
                <span>
                  Markdown source — supports headings, lists, quotes, code, links &amp; images
                </span>
                <div className="md-bar-actions">
                  <button type="button" className="btn-xs" onClick={importMarkdownFile}>
                    Import .md
                  </button>
                  <button type="button" className="btn-xs primary" onClick={toggleMarkdownMode}>
                    Apply &amp; return to rich view
                  </button>
                </div>
              </div>
              <textarea
                className="md-textarea"
                value={mdText}
                aria-label="Markdown chapter source"
                placeholder="# Heading&#10;&#10;Write in **Markdown**…"
                onChange={(e) => setMdText(e.target.value)}
                onBlur={() => syncMarkdownToEditor(mdText)}
              />
            </div>
          ) : (
            <EditorContent editor={editor} className="editor-content" />
          )}
        </article>
      </div>

      <div className="dock-container">
        {showMoreTools && !markdownMode && (
          <div className="dock-sub" role="toolbar" aria-label="Typography and alignment">
            <select
              className="dock-select"
              aria-label="Inline font family"
              title="Inline font family"
              value={
                BOOK_FONTS.find((f) => ui.fontFamily.includes(f.label))?.cssFamily ?? ui.fontFamily
              }
              onChange={(e) => {
                const v = e.target.value
                if (!v) editor.chain().focus().unsetFontFamily().run()
                else editor.chain().focus().setFontFamily(v).run()
              }}
            >
              <option value="">Book font</option>
              {BOOK_FONTS.map((f) => (
                <option key={f.key} value={f.cssFamily}>
                  {f.label}
                </option>
              ))}
            </select>

            <select
              className="dock-select"
              aria-label="Inline font size"
              title="Inline font size"
              value={ui.fontSize}
              onChange={(e) => {
                const v = e.target.value
                if (!v) {
                  editor.chain().focus().unsetFontSize().run()
                } else if (v === '__custom__') {
                  const custom = window.prompt('Enter font size (e.g. 22px or 18pt):', '22px')
                  if (custom && /^\d+(?:\.\d+)?(px|pt)$/i.test(custom.trim())) {
                    editor.chain().focus().setFontSize(custom.trim()).run()
                  }
                } else {
                  editor.chain().focus().setFontSize(v).run()
                }
              }}
            >
              <option value="">Size</option>
              {INLINE_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
              {ui.fontSize && !INLINE_SIZES.includes(ui.fontSize) && (
                <option value={ui.fontSize}>{ui.fontSize}</option>
              )}
              <option value="__custom__">Custom…</option>
            </select>

            {tool('A−', 'Decrease font size', false, () => {
              const raw = parseFloat(ui.fontSize)
              const cur = Number.isFinite(raw)
                ? ui.fontSize.toLowerCase().endsWith('pt')
                  ? raw * (4 / 3)
                  : raw
                : (typography?.fontSize ?? 19)
              editor
                .chain()
                .focus()
                .setFontSize(`${Math.max(10, Math.round(cur - 2))}px`)
                .run()
            })}
            {tool('A+', 'Increase font size', false, () => {
              const raw = parseFloat(ui.fontSize)
              const cur = Number.isFinite(raw)
                ? ui.fontSize.toLowerCase().endsWith('pt')
                  ? raw * (4 / 3)
                  : raw
                : (typography?.fontSize ?? 19)
              editor
                .chain()
                .focus()
                .setFontSize(`${Math.min(72, Math.round(cur + 2))}px`)
                .run()
            })}

            <label className="dock-color" title="Text color">
              <span style={{ borderBottomColor: ui.color || 'currentColor' }}>A</span>
              <input
                type="color"
                value={ui.color || '#14202b'}
                onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
              />
            </label>

            {tool('HL', 'Highlight text', ui.highlight, () =>
              editor.chain().focus().toggleHighlight({ color: '#fef08a' }).run()
            )}

            <span className="dock-sep" aria-hidden />

            {tool('◧', 'Align left', ui.alignLeft, () =>
              editor.chain().focus().setTextAlign('left').run()
            )}
            {tool('◫', 'Align center', ui.alignCenter, () =>
              editor.chain().focus().setTextAlign('center').run()
            )}
            {tool('◨', 'Align right', ui.alignRight, () =>
              editor.chain().focus().setTextAlign('right').run()
            )}
            {tool('≡', 'Justify', ui.alignJustify, () =>
              editor.chain().focus().setTextAlign('justify').run()
            )}

            <span className="dock-sep" aria-hidden />

            {tool('Link', 'Insert or remove link', ui.link, setLink)}
            {tool('Clear', 'Clear inline formatting', false, () =>
              editor.chain().focus().unsetAllMarks().run()
            )}

            <span className="dock-sep" aria-hidden />

            <button
              type="button"
              className="dock-btn dock-accent"
              onClick={onOpenDesign}
              title="Book cover, watermark & global typography"
            >
              Book design…
            </button>
          </div>
        )}

        <div className="dock" role="toolbar" aria-label="Formatting">
          {!markdownMode && (
            <>
              {tool(<b>B</b>, 'Bold (Ctrl+B)', ui.bold, () =>
                editor.chain().focus().toggleBold().run()
              )}
              {tool(<i>I</i>, 'Italic (Ctrl+I)', ui.italic, () =>
                editor.chain().focus().toggleItalic().run()
              )}
              {tool(<u>U</u>, 'Underline (Ctrl+U)', ui.underline, () =>
                editor.chain().focus().toggleUnderline().run()
              )}
              {tool(<s>S</s>, 'Strikethrough', ui.strike, () =>
                editor.chain().focus().toggleStrike().run()
              )}
              {tool(<code>{'<>'}</code>, 'Inline code', ui.code, () =>
                editor.chain().focus().toggleCode().run()
              )}
              <span className="dock-sep" aria-hidden />
              {tool('H1', 'Large heading', ui.h1, () =>
                editor.chain().focus().toggleHeading({ level: 1 }).run()
              )}
              {tool('H2', 'Medium heading', ui.h2, () =>
                editor.chain().focus().toggleHeading({ level: 2 }).run()
              )}
              {tool('H3', 'Small heading', ui.h3, () =>
                editor.chain().focus().toggleHeading({ level: 3 }).run()
              )}
              <span className="dock-sep" aria-hidden />
              {tool('•', 'Bullet list', ui.bulletList, () =>
                editor.chain().focus().toggleBulletList().run()
              )}
              {tool('1.', 'Numbered list', ui.orderedList, () =>
                editor.chain().focus().toggleOrderedList().run()
              )}
              {tool('“”', 'Block quote', ui.quote, toggleBlockquoteSmart)}
              {tool('{ }', 'Code block', ui.codeBlock, () =>
                editor.chain().focus().toggleCodeBlock().run()
              )}
              {tool('***', 'Scene break', false, () =>
                editor.chain().focus().setHorizontalRule().run()
              )}
              <span className="dock-sep" aria-hidden />
              {tool('Img', 'Insert illustration', false, insertIllustration)}
              {tool('Aa', 'Fonts, sizes & alignment', showMoreTools, () =>
                setShowMoreTools((s) => !s)
              )}
            </>
          )}

          {tool(
            'MD',
            markdownMode ? 'Switch to rich editor' : 'Edit as Markdown',
            markdownMode,
            () => toggleMarkdownMode()
          )}

          <span className="dock-sep" aria-hidden />
          <span className="dock-stat" aria-live="polite">
            <span className="num">{ui.words.toLocaleString()}</span> words
          </span>
          <span
            className={`dock-status${error || mediaError ? ' is-error' : ''}`}
            aria-live="polite"
          >
            {error || mediaError || status}
          </span>
          <span className="dock-sep" aria-hidden />
          <button
            type="button"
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
    </div>
  )
}
