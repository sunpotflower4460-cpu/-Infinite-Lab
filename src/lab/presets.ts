import { parseConfig, type LabConfig } from './config'

export interface Preset {
  id: string
  name: string
  /** What the preset actually does (the rule), not an aesthetic claim. */
  description: string
  config: LabConfig
}

/**
 * Built-in presets (spec §24). Names are labels only; each description states the rule.
 * Stored in the same JSON shape as exports, e.g.
 *   { "constant": "pi", "experiment": "circle-chain", "parameters": { "radiusScale": 2 } }
 */
const RAW: { id: string; name: string; description: string; config: unknown }[] = [
  {
    id: 'pi-walk',
    name: 'Pi Walk',
    description: 'Digit Circle Walk over 10,000 digits of π',
    config: { constant: 'pi', precision: 10_000, experiment: 'digit-circle-walk', parameters: {} },
  },
  {
    id: 'pi-circle-chain',
    name: 'Pi Circle Chain',
    description: 'Circle Chain with cumulative angles (θ[n] = θ[n−1] + digit/10·2π)',
    config: {
      constant: 'pi',
      precision: 10_000,
      experiment: 'circle-chain',
      parameters: { radiusScale: 2, cumulative: true },
    },
  },
  {
    id: 'pi-flower',
    name: 'Pi Flower',
    description: 'Circle Chain with absolute angles (θ[n] = digit/10·2π) and centre links',
    config: {
      constant: 'pi',
      precision: 10_000,
      experiment: 'circle-chain',
      parameters: { radiusScale: 3, cumulative: false, drawLinks: true },
    },
  },
  {
    id: 'pi-orbit',
    name: 'Pi Orbit',
    description: 'Pi Rotation: turn π° per step, move 5',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'pi-rotation',
      parameters: { modifier: 1, distance: 5 },
    },
  },
  {
    id: 'pi-spiral',
    name: 'Pi Spiral',
    description: 'Pi Rotation: turn 10π° (≈ 31.4159°) per step, move 5',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'pi-rotation',
      parameters: { modifier: 10, distance: 5 },
    },
  },
  {
    id: 'pi-two-arm',
    name: 'Pi Two-Arm (reference candidate)',
    description:
      'Two-Arm Rotation: pen traces e^{it} + e^{iπt}, dt = 0.05 — candidate rule for docs/reference',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm',
      parameters: { dt: 0.05, r1: 1, r2: 1, scale: 100 },
    },
  },
  {
    id: 'pi-film',
    name: 'π Film (reference video look)',
    description:
      'Two-Arm Rotation e^{it} + e^{iπt}, dt = 0.05 — the rule identified in the reference video (arms shown as a guide, never stored)',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm',
      parameters: { dt: 0.05, r1: 1, r2: 1, scale: 100, drawArms: true },
    },
  },
  {
    id: 'pi-two-arm-torus',
    name: 'Pi Two-Arm 3D: Torus',
    description:
      'Two-arm machine with arm 2 turning π× as fast in the vertical plane (arms 1.3 and 1, dt = 0.05): the pen fills a torus; 3D view',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus',
      parameters: { dt: 0.05, r1: 1.3, r2: 1, scale: 100, drawArms: true },
    },
  },
  {
    id: 'sync-free',
    name: 'Sync ① 結合なし：π はけっして戻らない',
    description: 'K = 0：Torus と同じ。速さの比 π は無理数なので、軌跡は閉じずにトーラス面を埋めていく',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0 },
    },
  },
  {
    id: 'sync-free-reverse',
    name: 'Sync ①逆 結合なし・腕2が逆回り：① の鏡像',
    description:
      'K = 0、腕2だけ逆向きに π 倍で回る。トーラスは ① を上下に映した鏡像（真上から見た影は同じ）で、巻きの向きが逆。一周ごとのずれは ① の +51° に対して −51°',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0, reverse2: true },
    },
  },
  {
    id: 'sync-22-7',
    name: 'Sync ② 比較：22/7 は 7 周で閉じる',
    description: 'K = 0、比 22/7（分数）：結合がなくても 7 周で元の点に戻る。① と見比べる用',
    config: {
      constant: 'frac-22-7',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0 },
    },
  },
  {
    id: 'sync-pi-below',
    name: 'Sync ③ π・閾値の手前 K = 0.88：まだ揃わない',
    description:
      '比 π、K = 0.88。整数比 3/1 に引き込まれる理論の閾値は K = 2π(π − 3) ≈ 0.8896。その少し手前なので比は 3.02 前後で揃わない',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.88 },
    },
  },
  {
    id: 'sync-pi-3',
    name: 'Sync ④ π・K = 0.90：3/1 に引き込まれて閉じる',
    description:
      '比 π、K = 0.90（閾値 0.8896 の少し上）：100 周ほどで比がちょうど 3 になり、毎周同じ輪を通る',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.9 },
      presentation: { trail: 10000 },
    },
  },
  {
    id: 'sync-pi-3-reverse',
    name: 'Sync ④逆 逆回り・K = 0.90：−3/1 に揃う',
    description: '④ と同じ K = 0.90 で腕2だけ逆向き。同じ閾値で、逆向きに 3 回転（比 −3/1）に揃う。④ の鏡像',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.9, reverse2: true },
      presentation: { trail: 10000 },
    },
  },
  {
    id: 'sync-7-2',
    name: 'Sync ⑤ 7/2 に揃う（比 π + 0.36、K = 0.7）',
    description: '自然な比 3.5016 を K = 0.7 で結合：数十周で比がちょうど 7/2 になり、2 周ごとに同じ道に戻る',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.7, detune: 0.36 },
      presentation: { trail: 10000 },
    },
  },
  {
    id: 'sync-7-2-start',
    name: 'Sync ⑥ 始め方を変えても同じ輪へ（⑤ を 180° から）',
    description: '⑤ と同じ法則で、腕 2 の出発角だけ 180°：途中は違うが、最後は ⑤ と同じ閉じた輪に落ち着く',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.7, detune: 0.36, phase2: 180 },
      presentation: { trail: 10000 },
    },
  },
  {
    id: 'sync-18-5',
    name: 'Sync ⑦ 分数の階段：18/5 に揃う（K = 0.95）',
    description:
      '自然な比 3.5916、K = 0.95：比がちょうど 18/5 になり、5 周ごとに戻る。Δ を少しずつ変えると 7/2・18/5・11/3 … と段が並ぶ（悪魔の階段）',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.95, detune: 0.45 },
      presentation: { trail: 10000 },
    },
  },
  {
    id: 'sync-golden',
    name: 'Sync ⑧ 黄金比は揃いにくい（φ、K = 0.95）',
    description: '比 φ ≈ 1.618 は分数から最も遠い無理数。K = 0.95 でも閉じず、比は 1.63 前後で揃わない',
    config: {
      constant: 'phi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 0.95 },
    },
  },
  {
    id: 'sync-doubling',
    name: 'Sync ⑨ 強すぎると周期が倍に（K = 1.9）',
    description:
      '⑤ と同じ自然な比で K = 1.9：比は 7/2 のままだが、戻るまでの周回が 2 → 4 → … と増え（K = 1.5 で 4 周）、この値では 16 周',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 1.9, detune: 0.36 },
      presentation: { trail: 10000 },
    },
  },
  {
    id: 'sync-chaos',
    name: 'Sync ⑩ さらに強いと乱れる（K = 2、カオス）',
    description: '⑤ と同じ自然な比で K = 2：いつまでも同じ道に戻らず、近い周期どうしのずれも大きい（カオス）',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-torus-sync',
      parameters: { K: 2, detune: 0.36 },
    },
  },
  {
    id: 'pi-two-arm-ball',
    name: 'Pi Two-Arm 3D: Ball',
    description:
      'Two-arm machine (speeds 1 and π, dt = 0.05) on a table turning π² times as fast: the pen fills a ball; 3D view',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-ball',
      parameters: { dt: 0.05, r1: 1, r2: 1, scale: 100, drawArms: true },
    },
  },
  {
    id: 'pi-two-arm-height',
    name: 'Pi Two-Arm 3D: Height',
    description:
      'The two-arm pen path e^{it} + e^{iπt} (dt = 0.05) lifted by time, z = 100 × 0.01 × t; 3D view',
    config: {
      constant: 'pi',
      precision: 100_000,
      experiment: 'two-arm-height',
      parameters: { dt: 0.05, r1: 1, r2: 1, scale: 100, rise: 0.01 },
    },
  },
  {
    id: 'playground-spec',
    name: 'Playground: spec example',
    description: 'Formula Playground with ANGLE = digit × π / 5, RADIUS = digit × 2, DISTANCE = 5',
    config: {
      constant: 'pi',
      precision: 10_000,
      experiment: 'playground',
      formulas: { angle: 'digit × π / 5', radius: 'digit × 2', distance: '5' },
    },
  },
  {
    id: 'playground-turning',
    name: 'Playground: turning walk',
    description: 'Formula Playground: each digit turns the walker by digit × 36° (angle accumulates)',
    config: {
      constant: 'pi',
      precision: 10_000,
      experiment: 'playground',
      formulas: { angle: '(angle_prev + digit × π / 5) mod 2π', radius: 'digit / 2', distance: '3' },
    },
  },
  {
    id: 'playground-exact-rotation',
    name: 'Playground: C-radian rotation',
    description:
      'Formula Playground: heading (n × C) mod 2π, reduced exactly in BigInt; radius from the digit',
    config: {
      constant: 'pi',
      precision: 10_000,
      experiment: 'playground',
      formulas: { angle: '(n × C) mod 2π', radius: 'digit / 3', distance: '4' },
    },
  },
]

export const PRESETS: Preset[] = RAW.map((p) => ({ ...p, config: parseConfig(p.config) }))
