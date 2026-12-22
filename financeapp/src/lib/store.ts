/**
 * Estado de INTERFACE apenas (avisos, modais abertos). Os dados financeiros vêm
 * do cofre criptografado (src/lib/queries.ts) e nunca são guardados no localStorage.
 */
import { create } from 'zustand'

export interface Toast {
  id: number
  message: string
  kind: 'success' | 'error' | 'info'
}

interface UIStore {
  toasts: Toast[]
  toast: (message: string, kind?: Toast['kind']) => void
  dismiss: (id: number) => void
  newTransactionOpen: boolean
  setNewTransactionOpen: (open: boolean) => void
}

let nextId = 1

export const useUI = create<UIStore>()((set) => ({
  toasts: [],
  toast: (message, kind = 'success') => {
    const id = nextId++
    // Um por vez: vários juntos cobriam a tela no celular.
    set({ toasts: [{ id, message, kind }] })
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 6000 : 3500)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  newTransactionOpen: false,
  setNewTransactionOpen: (open) => set({ newTransactionOpen: open }),
}))
