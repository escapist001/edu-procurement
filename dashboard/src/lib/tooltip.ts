import type { ReactNode } from 'react'
import { create } from 'zustand'

interface TipState {
  node: ReactNode
  x: number
  y: number
  open: boolean
  show: (x: number, y: number, node: ReactNode) => void
  hide: () => void
}
export const useTip = create<TipState>((set) => ({
  node: null,
  x: 0,
  y: 0,
  open: false,
  show: (x, y, node) => set({ x, y, node, open: true }),
  hide: () => set({ open: false }),
}))
