/** Reads an image File into a data URL, downscaling only if larger than `maxDim`. */
export function readImageAsDataUrl(file: File, maxDim = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read that image file.'))
    reader.onload = () => {
      const rawUrl = String(reader.result ?? '')
      if (!rawUrl.startsWith('data:image/')) {
        reject(new Error('That file does not look like an image.'))
        return
      }
      const img = new Image()
      img.onerror = () => reject(new Error('Could not decode that image.'))
      img.onload = () => {
        const { width, height } = img
        const needsResize = width > maxDim || height > maxDim
        const isWebpOrSvg =
          file.type === 'image/webp' ||
          file.type === 'image/svg+xml' ||
          rawUrl.startsWith('data:image/webp')
        if (!needsResize && !isWebpOrSvg) {
          resolve(rawUrl)
          return
        }
        const scale = needsResize ? Math.min(maxDim / width, maxDim / height) : 1
        const w = Math.max(1, Math.round(width * scale))
        const h = Math.max(1, Math.round(height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(rawUrl)
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        const outType = file.type === 'image/png' || isWebpOrSvg ? 'image/png' : 'image/jpeg'
        resolve(canvas.toDataURL(outType, 0.9))
      }
      img.src = rawUrl
    }
    reader.readAsDataURL(file)
  })
}

export function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}
