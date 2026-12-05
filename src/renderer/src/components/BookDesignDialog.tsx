import { useEffect, useState } from 'react'
import { BOOK_FONTS } from '../../../shared/fonts'
import type {
  BookFontKey,
  CoverSettings,
  TypographySettings,
  WatermarkSettings
} from '../../../shared/types'
import { pickImageFile, readImageAsDataUrl } from '../utils/imageFile'

type Tab = 'cover' | 'watermark' | 'typography'

const COVER_PALETTES = [
  { name: 'Midnight', bg: '#18222f', fg: '#f4efe6' },
  { name: 'Parchment', bg: '#f4efe6', fg: '#1a2430' },
  { name: 'Forest', bg: '#1e352b', fg: '#f2efe9' },
  { name: 'Burgundy', bg: '#4a1c24', fg: '#f6efe8' },
  { name: 'Slate', bg: '#2f3640', fg: '#eef1f4' }
]

const WATERMARK_PRESETS = ['DRAFT', 'CONFIDENTIAL', 'ADVANCE READER COPY', 'REVIEW COPY']

interface Props {
  title: string
  author: string
  cover: CoverSettings
  watermark: WatermarkSettings
  typography: TypographySettings
  onCover: (cover: CoverSettings) => void
  onWatermark: (watermark: WatermarkSettings) => void
  onTypography: (typography: TypographySettings) => void
  onClose: () => void
}

export default function BookDesignDialog({
  title,
  author,
  cover,
  watermark,
  typography,
  onCover,
  onWatermark,
  onTypography,
  onClose
}: Props): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('cover')
  const [imageError, setImageError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const uploadCover = async (): Promise<void> => {
    setImageError('')
    try {
      const file = await pickImageFile()
      if (!file) return
      const dataUrl = await readImageAsDataUrl(file, 1800)
      onCover({ ...cover, image: dataUrl })
    } catch (e) {
      setImageError((e as Error).message)
    }
  }

  const coverStyle = cover.style ?? 'classic'
  const coverBg = cover.bgColor ?? '#18222f'
  const coverFg = cover.textColor ?? '#f4efe6'

  const fontSize = typography.fontSize ?? 19
  const lineHeight = typography.lineHeight ?? 1.8
  const fontKey: BookFontKey = typography.font ?? 'literata'

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="design-title"
      >
        <div className="modal-head">
          <h2 id="design-title">Book design &amp; style</h2>
          <button className="icon-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="tabs" role="tablist" aria-label="Design sections">
          <button role="tab" aria-selected={tab === 'cover'} onClick={() => setTab('cover')}>
            Book cover
          </button>
          <button
            role="tab"
            aria-selected={tab === 'watermark'}
            onClick={() => setTab('watermark')}
          >
            Watermark
          </button>
          <button
            role="tab"
            aria-selected={tab === 'typography'}
            onClick={() => setTab('typography')}
          >
            Typography
          </button>
        </div>

        {tab === 'cover' && (
          <div className="design-grid">
            <div className="cover-preview-wrap">
              {cover.image ? (
                <div className="cover-preview is-image">
                  <img src={cover.image} alt="Book cover preview" />
                </div>
              ) : (
                <div
                  className={`cover-preview is-typo style-${coverStyle}`}
                  style={{ background: coverBg, color: coverFg }}
                >
                  <div className="cover-preview-frame">
                    {author && <span className="cp-author">{author}</span>}
                    <strong className="cp-title">{title || 'Untitled book'}</strong>
                    {cover.subtitle && <span className="cp-sub">{cover.subtitle}</span>}
                  </div>
                </div>
              )}
            </div>

            <div className="design-controls">
              <div className="control-row">
                <button className="btn primary" type="button" onClick={uploadCover}>
                  {cover.image ? 'Replace cover image' : 'Upload cover image'}
                </button>
                {cover.image && (
                  <button
                    className="btn"
                    type="button"
                    onClick={() => onCover({ ...cover, image: undefined })}
                  >
                    Remove image
                  </button>
                )}
              </div>
              {imageError && <p className="error">{imageError}</p>}

              <div className="field">
                <label htmlFor="cover-subtitle">Subtitle or tagline</label>
                <input
                  id="cover-subtitle"
                  value={cover.subtitle ?? ''}
                  placeholder="Optional subtitle on cover & title page"
                  onChange={(e) => onCover({ ...cover, subtitle: e.target.value })}
                />
              </div>

              {!cover.image && (
                <>
                  <div className="control-group">
                    <span className="control-label">Cover layout</span>
                    <div className="pill-row">
                      {(['classic', 'modern', 'minimal'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`pill${coverStyle === s ? ' is-active' : ''}`}
                          onClick={() => onCover({ ...cover, style: s })}
                        >
                          {s[0].toUpperCase() + s.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="control-group">
                    <span className="control-label">Color palette</span>
                    <div className="palette-row">
                      {COVER_PALETTES.map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          className={`swatch-btn${coverBg === p.bg && coverFg === p.fg ? ' is-active' : ''}`}
                          title={p.name}
                          style={{ background: p.bg, color: p.fg }}
                          onClick={() =>
                            onCover({ ...cover, style: coverStyle, bgColor: p.bg, textColor: p.fg })
                          }
                        >
                          Aa
                        </button>
                      ))}
                      <label className="color-pick" title="Custom background color">
                        <span>Bg</span>
                        <input
                          type="color"
                          value={coverBg}
                          onChange={(e) =>
                            onCover({ ...cover, style: coverStyle, bgColor: e.target.value })
                          }
                        />
                      </label>
                      <label className="color-pick" title="Custom text color">
                        <span>Text</span>
                        <input
                          type="color"
                          value={coverFg}
                          onChange={(e) =>
                            onCover({ ...cover, style: coverStyle, textColor: e.target.value })
                          }
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'watermark' && (
          <div className="design-controls">
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={watermark.enabled}
                onChange={(e) =>
                  onWatermark({
                    ...watermark,
                    enabled: e.target.checked,
                    text: watermark.text || 'DRAFT'
                  })
                }
              />
              <span>Show watermark on manuscript pages and PDF / Word exports</span>
            </label>

            <div className="field">
              <label htmlFor="wm-text">Watermark text</label>
              <input
                id="wm-text"
                value={watermark.text}
                placeholder="e.g. DRAFT, CONFIDENTIAL, REVIEW COPY"
                onChange={(e) => onWatermark({ ...watermark, enabled: true, text: e.target.value })}
              />
            </div>

            <div className="pill-row">
              {WATERMARK_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`pill${watermark.text === preset ? ' is-active' : ''}`}
                  onClick={() => onWatermark({ ...watermark, enabled: true, text: preset })}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="slider-grid">
              <label className="slider-field">
                <span>
                  Opacity <strong>{Math.round((watermark.opacity ?? 0.12) * 100)}%</strong>
                </span>
                <input
                  type="range"
                  min="0.04"
                  max="0.35"
                  step="0.01"
                  value={watermark.opacity ?? 0.12}
                  onChange={(e) =>
                    onWatermark({ ...watermark, opacity: parseFloat(e.target.value) })
                  }
                />
              </label>

              <div className="control-group">
                <span className="control-label">Angle</span>
                <div className="pill-row">
                  {([-45, -30, 0] as const).map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      className={`pill${(watermark.angle ?? -45) === deg ? ' is-active' : ''}`}
                      onClick={() => onWatermark({ ...watermark, angle: deg })}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>

              <div className="control-group">
                <span className="control-label">Size</span>
                <div className="pill-row">
                  {(['small', 'medium', 'large'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={`pill${(watermark.size ?? 'medium') === sz ? ' is-active' : ''}`}
                      onClick={() => onWatermark({ ...watermark, size: sz })}
                    >
                      {sz[0].toUpperCase() + sz.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <label className="color-pick" title="Watermark color">
                <span>Color</span>
                <input
                  type="color"
                  value={watermark.color ?? '#4f5b66'}
                  onChange={(e) => onWatermark({ ...watermark, color: e.target.value })}
                />
              </label>
            </div>

            <div className="wm-mini-preview" aria-hidden>
              <p>
                “The morning light fell across the desk as she opened the ledger and began to
                write…”
              </p>
              {watermark.enabled && watermark.text.trim() && (
                <span
                  className={`wm-mini-text size-${watermark.size ?? 'medium'}`}
                  style={{
                    opacity: watermark.opacity ?? 0.12,
                    transform: `rotate(${watermark.angle ?? -45}deg)`,
                    color: watermark.color ?? '#4f5b66'
                  }}
                >
                  {watermark.text}
                </span>
              )}
            </div>
          </div>
        )}

        {tab === 'typography' && (
          <div className="design-controls">
            <div className="control-group">
              <span className="control-label">Book font</span>
              <div className="font-grid">
                {BOOK_FONTS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`font-card${fontKey === f.key ? ' is-active' : ''}`}
                    style={{ fontFamily: f.cssFamily }}
                    onClick={() => onTypography({ ...typography, font: f.key })}
                  >
                    <span className="font-sample">Aa</span>
                    <span className="font-name">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="slider-grid">
              <label className="slider-field">
                <span>
                  Font size <strong>{fontSize}px</strong>
                </span>
                <input
                  type="range"
                  min="12"
                  max="32"
                  step="1"
                  value={fontSize}
                  onChange={(e) =>
                    onTypography({ ...typography, fontSize: Number(e.target.value) })
                  }
                />
              </label>

              <label className="slider-field">
                <span>
                  Line spacing <strong>{lineHeight.toFixed(1)}</strong>
                </span>
                <input
                  type="range"
                  min="1.3"
                  max="2.2"
                  step="0.1"
                  value={lineHeight}
                  onChange={(e) =>
                    onTypography({ ...typography, lineHeight: parseFloat(e.target.value) })
                  }
                />
              </label>
            </div>

            <div className="control-row-split">
              <div className="control-group">
                <span className="control-label">Paragraphs</span>
                <div className="pill-row">
                  <button
                    type="button"
                    className={`pill${(typography.paragraphStyle ?? 'indent') === 'indent' ? ' is-active' : ''}`}
                    onClick={() => onTypography({ ...typography, paragraphStyle: 'indent' })}
                  >
                    Indented
                  </button>
                  <button
                    type="button"
                    className={`pill${typography.paragraphStyle === 'block' ? ' is-active' : ''}`}
                    onClick={() => onTypography({ ...typography, paragraphStyle: 'block' })}
                  >
                    Spaced blocks
                  </button>
                </div>
              </div>

              <div className="control-group">
                <span className="control-label">Page width</span>
                <div className="pill-row">
                  {(['narrow', 'standard', 'wide'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      className={`pill${(typography.pageWidth ?? 'standard') === w ? ' is-active' : ''}`}
                      onClick={() => onTypography({ ...typography, pageWidth: w })}
                    >
                      {w[0].toUpperCase() + w.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="modal-actions">
          {tab === 'typography' && (
            <button className="btn" type="button" onClick={() => onTypography({})}>
              Reset defaults
            </button>
          )}
          <button className="btn primary" type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
