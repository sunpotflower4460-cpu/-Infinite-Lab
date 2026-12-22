import strip from '../../tori/drop.png'
import { More, Section } from '../Golden/Sections'

const TIMES = [0, 120, 164, 200, 240, 400]

export function DropResultSection() {
  return (
    <Section
      id="tori-drop-result"
      n={2}
      title="しずくの実験の結果"
      gist={
        <>
          丸いしずくは、風があれば<b>自分で穴をあけてトーラスになりました</b>（8 回中 8 回）。でも
          <b>トーラスが、さらに自分で分かれて増える</b>ことは、まだ確かめられていません。
        </>
      }
      look={[
        <>
          上の段は風の向きから、下の段は横から見た絵です。時刻 164 で<b>輪と、中心の玉</b>に分かれます。
        </>,
        <>
          時刻 240 からは、輪が箱いっぱいに広がって<b>四角く曲がります</b>。ここから先の形は、箱のせいです。
        </>,
      ]}
      figure={
        <div>
          <img
            src={strip}
            alt="しずくが輪と玉に分かれていく様子"
            style={{ width: '100%', display: 'block' }}
          />
          <div
            className="muted small mono"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${TIMES.length}, 1fr)`,
              textAlign: 'center',
            }}
          >
            {TIMES.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <p className="muted small">数字は時刻。登録した計算の 1 本目の記録です。</p>
        </div>
      }
    >
      <table className="room-table">
        <thead>
          <tr>
            <th>条件（3D）</th>
            <th>トーラスになった回</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>風をずっと</th>
            <td className="mono" data-testid="drop-torus-wind">
              8 / 8
            </td>
          </tr>
          <tr>
            <th>穴があく前に風を止める</th>
            <td className="mono">0 / 8</td>
          </tr>
          <tr>
            <th>風なし</th>
            <td className="mono">0 / 4</td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>大きな箱で確かめると：</b>中心に残った玉も、あとから 2 つ目のトーラスになりました（2 回中 2
        回）。でも、できたトーラスが自分で分かれることは 4 回とも一度もありませんでした。
      </p>
      <More label="当たった予想のうち、証拠に使わないもの">
        <p className="muted small">
          「分かれた子がトーラスになり、また分かれる」という予想は、登録した数え方では 8 回中 8
          回で当たりました。けれど、その数え方は箱をつらぬく棒も「穴 1 つ」と数えていました。それを除くと 0
          回です。そのため、増えた証拠には使いません。
        </p>
        <p className="muted small">
          大きな箱の計算は、あとから行った探索です。しずくの量は増えも減りもしないので、分かれるほど小さくなります。水に落としたインクが輪になることは昔から知られていて（文献は記憶によるもので、未確認）、新しい発見ではありません。
        </p>
      </More>
    </Section>
  )
}
