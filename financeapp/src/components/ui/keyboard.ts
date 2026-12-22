import { useEffect, type RefObject } from 'react'

interface Visible { height: number; offsetTop: number; scale: number }

/** Barras do navegador também encolhem a área visível, mas pouco. Um teclado ocupa bem mais que isto. */
const KEYBOARD_MIN = 120

/** Quanto o teclado cobre embaixo e quanto sobra de tela. `null` sem teclado (ou com a tela ampliada pelos dedos). */
export function keyboardSpace(windowHeight: number, view: Visible): { inset: number; visible: number } | null {
  if (view.scale > 1.01 || windowHeight - view.height < KEYBOARD_MIN) return null
  return { inset: Math.max(0, Math.round(windowHeight - view.height - view.offsetTop)), visible: Math.round(view.height) }
}

/**
 * No iPhone o teclado passa por cima da página sem mudar o tamanho dela, e cobria o
 * botão de salvar. Enquanto a janela está aberta, ela sobe e encolhe para caber no que sobra.
 */
export function useKeyboardSpace(open: boolean, panel: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    if (!open || !view) return
    const { style } = document.documentElement
    let shown = 0
    const clear = () => {
      style.removeProperty('--keyboard-inset')
      style.removeProperty('--visible-height')
    }
    const update = () => {
      const space = keyboardSpace(window.innerHeight, view)
      const before = shown
      shown = space?.visible ?? 0
      if (!space) return clear()
      style.setProperty('--keyboard-inset', `${space.inset}px`)
      style.setProperty('--visible-height', `${space.visible}px`)
      // Só quando o teclado abre ou muda de tamanho: rolar a tela com o dedo não pode ser desfeito.
      if (shown === before) return
      const field = document.activeElement
      if (field && panel.current?.querySelector('.modal-sheet-body')?.contains(field)) {
        requestAnimationFrame(() => field.scrollIntoView({ block: 'center' }))
      }
    }
    update()
    view.addEventListener('resize', update)
    view.addEventListener('scroll', update)
    return () => {
      view.removeEventListener('resize', update)
      view.removeEventListener('scroll', update)
      clear()
    }
  }, [open, panel])
}
