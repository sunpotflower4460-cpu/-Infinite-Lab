import { useEffect } from 'react'
import { closeLifeRoom } from '../../life/room'
import { DnaRingSection } from './DnaRingSection'
import { HeartSection } from './HeartSection'
import { PlaneSection } from './PlaneSection'
import { BoxSection } from './BoxSection'
import { BreathSection } from './BreathSection'
import { HeartBreathSection } from './HeartBreathSection'
import { BalanceSection, TaijiSection } from './YinYangSection'
import { RingsSection } from './RingsSection'
import { SupercoilSection } from './SupercoilSection'
import { SwirlSection } from './SwirlSection'

/**
 * The "DNA と心臓" room: tori that are not drawn by hand but follow from measured numbers and
 * physical laws — the double strand closed into a ring, its supercoiling, and the vortex ring
 * of the heart's inflow.
 */
export function LifeRoom() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeLifeRoom()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="room" role="dialog" aria-label="DNA と心臓の部屋" data-testid="life-room">
      <header className="room-head">
        <div>
          <h2>
            <span className="accent">DNA</span> と <span className="accent">心臓</span> の部屋
          </h2>
          <p className="muted">
            トーラスを「描く」のではなく、実際の数値と物理の法則から「どういう形になるか」を計算して見る部屋です。
          </p>
        </div>
        <button className="room-close" onClick={closeLifeRoom} aria-label="Close the room">
          ✕
        </button>
      </header>
      <nav className="room-nav" aria-label="Sections">
        <a href="#life" onClick={jump('dna-ring')}>
          1 二本鎖を輪にする
        </a>
        <a href="#life" onClick={jump('supercoil')}>
          2 超らせん
        </a>
        <a href="#life" onClick={jump('heart')}>
          3 心臓の渦の輪
        </a>
        <a href="#life" onClick={jump('rings')}>
          4 二つの渦の輪
        </a>
        <a href="#life" onClick={jump('swirl')}>
          5 旋回する渦の輪
        </a>
        <a href="#life" onClick={jump('plane')}>
          6 トーラスの上の渦
        </a>
        <a href="#life" onClick={jump('box')}>
          7 3 次元のトーラスの中の渦
        </a>
        <a href="#life" onClick={jump('balance')}>
          8 トーラスの陰陽
        </a>
        <a href="#life" onClick={jump('taiji')}>
          9 ☯ の条件・点・鼓動
        </a>
        <a href="#life" onClick={jump('breath')}>
          10 呼吸するトーラス
        </a>
        <a href="#life" onClick={jump('heartbreath')}>
          11 心拍と呼吸のトーラス
        </a>
      </nav>
      <main className="room-body">
        <div className="room-intro">
          <p className="muted">
            <span className="room-tag room-tag-測定">測定</span> はこのページでその場で計算した値、
            <span className="room-tag room-tag-文献">文献</span>{' '}
            は実験で測られた値（教科書・論文の代表値）です。置いたもの（前提）と、計算から出たもの（結果）を分けて書きます。
          </p>
        </div>
        <DnaRingSection />
        <SupercoilSection />
        <HeartSection />
        <RingsSection />
        <SwirlSection />
        <PlaneSection />
        <BoxSection />
        <BalanceSection />
        <TaijiSection />
        <BreathSection />
        <HeartBreathSection />
      </main>
    </div>
  )
}

const jump = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault()
  document.getElementById(`room-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
