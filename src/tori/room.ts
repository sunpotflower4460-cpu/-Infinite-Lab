import { create } from 'zustand'

/** The "小さなトーラス" room: a full-screen page over the lab (#tori), like the other rooms. */
export const useToriRoom = create<{ open: boolean }>(() => ({ open: false }))

let openedFromLab = false

export function openToriRoom(): void {
  openedFromLab = true
  window.location.hash = '#tori'
}

export function closeToriRoom(): void {
  if (openedFromLab) {
    openedFromLab = false
    window.history.back()
  } else window.location.hash = '#lab'
}
