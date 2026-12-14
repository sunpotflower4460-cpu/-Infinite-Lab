import { create } from 'zustand'

/** The "DNA と心臓" room: a full-screen page over the lab (#life), like the golden room. */
export const useLifeRoom = create<{ open: boolean }>(() => ({ open: false }))

let openedFromLab = false

export function openLifeRoom(): void {
  openedFromLab = true
  window.location.hash = '#life'
}

export function closeLifeRoom(): void {
  if (openedFromLab) {
    openedFromLab = false
    window.history.back()
  } else window.location.hash = '#lab'
}
