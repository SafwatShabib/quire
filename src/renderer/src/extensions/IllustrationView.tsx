import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'

export default function IllustrationView({
  node,
  updateAttributes,
  deleteNode,
  selected
}: NodeViewProps): React.JSX.Element {
  const src = String(node.attrs.src ?? '')
  const alt = String(node.attrs.alt ?? '')
  const caption = String(node.attrs.caption ?? '')
  const width = (node.attrs.width as 'small' | 'medium' | 'full') ?? 'medium'
  const align = (node.attrs.align as 'left' | 'center' | 'right') ?? 'center'

  return (
    <NodeViewWrapper
      as="figure"
      className={`illustration-node size-${width} align-${align}${selected ? ' is-selected' : ''}`}
      data-drag-handle=""
    >
      <div className="illustration-frame">
        <img src={src} alt={alt || caption || 'Illustration'} draggable={false} />
        <div className="illustration-controls" contentEditable={false}>
          <div className="ill-group" role="group" aria-label="Image size">
            {(['small', 'medium', 'full'] as const).map((w) => (
              <button
                key={w}
                type="button"
                className={width === w ? 'is-active' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => updateAttributes({ width: w })}
                title={`Size: ${w}`}
              >
                {w === 'small' ? 'S' : w === 'medium' ? 'M' : 'L'}
              </button>
            ))}
          </div>
          <div className="ill-group" role="group" aria-label="Image alignment">
            {(['left', 'center', 'right'] as const).map((a) => (
              <button
                key={a}
                type="button"
                className={align === a ? 'is-active' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => updateAttributes({ align: a })}
                title={`Align ${a}`}
              >
                {a === 'left' ? '◧' : a === 'center' ? '◫' : '◨'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ill-delete"
            onMouseDown={(e) => e.preventDefault()}
            onClick={deleteNode}
            title="Remove illustration"
            aria-label="Remove illustration"
          >
            ×
          </button>
        </div>
      </div>
      <input
        className="illustration-caption"
        value={caption}
        placeholder="Add an illustration caption (optional)…"
        onChange={(e) => updateAttributes({ caption: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
    </NodeViewWrapper>
  )
}
