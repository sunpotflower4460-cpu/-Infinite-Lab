import { useEffect } from 'react'
import { closeToriRoom } from '../../tori/room'
import { DivideSection } from './DivideSection'
import { DropResultSection } from './DropResultSection'
import { DropSection } from './DropSection'
import { LiveSection } from './LiveSection'
import { ResultSection } from './ResultSection'

/**
 * The "小さなトーラス" room: vortex rings fed by a wind. No rule says "ring", "divide" or
 * "multiply"; the room shows what the superfluid law does, live and in the registered runs.
 */
export function ToriRoom() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeToriRoom()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="room" role="dialog" aria-label="小さなトーラスの部屋" data-testid="tori-room">
      <header className="room-head">
        <div>
          <h2>
            <span className="accent">小さなトーラス</span> の部屋
          </h2>
          <p className="muted">
            渦と渦から小さな輪が生まれ、餌を食べて生き続け、分かれて増えるか。規則に書かずに確かめる部屋です。
          </p>
        </div>
        <button className="room-close" onClick={closeToriRoom} aria-label="Close the room">
          ✕
        </button>
      </header>
      <main className="room-body">
        <DropSection />
        <DropResultSection />
        <LiveSection />
        <DivideSection />
        <ResultSection />
      </main>
    </div>
  )
}
