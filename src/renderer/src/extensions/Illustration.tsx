import Image from '@tiptap/extension-image'
import { ReactNodeViewRenderer } from '@tiptap/react'
import IllustrationView from './IllustrationView'

export const Illustration = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caption: { default: '' },
      width: { default: 'medium' },
      align: { default: 'center' }
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(IllustrationView)
  }
})
