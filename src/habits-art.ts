/**
 * Flat habit artwork, drawn for Checkkit on a 32 by 32 grid. A habit keeps its emoji as the saved icon;
 * the circle shows this art when one matches and the emoji itself otherwise.
 */
type Paint = {
  fill?: string
  stroke?: string
  strokeWidth?: number
  strokeLinecap?: 'round'
  strokeLinejoin?: 'round'
  opacity?: number
}
export type Shape =
  | readonly ['path', { d: string } & Paint]
  | readonly ['circle', { cx: number; cy: number; r: number } & Paint]
  | readonly ['ellipse', { cx: number; cy: number; rx: number; ry: number } & Paint]
  | readonly ['rect', { x: number; y: number; width: number; height: number; rx?: number } & Paint]

const p = (d: string, fill: string, extra: Paint = {}): Shape => ['path', { d, fill, ...extra }]
const line = (d: string, stroke: string, strokeWidth: number, extra: Paint = {}): Shape => [
  'path',
  { d, fill: 'none', stroke, strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round', ...extra },
]
const c = (cx: number, cy: number, r: number, fill: string, extra: Paint = {}): Shape => [
  'circle',
  { cx, cy, r, fill, ...extra },
]
const e = (cx: number, cy: number, rx: number, ry: number, fill: string): Shape => [
  'ellipse',
  { cx, cy, rx, ry, fill },
]
const r = (x: number, y: number, width: number, height: number, rx: number, fill: string): Shape => [
  'rect',
  { x, y, width, height, rx, fill },
]

const ink = '#3a3f4b'
const blue = '#3d7cf2'
const sky = '#7bc4fa'
const red = '#ff5a5f'
const orange = '#ff8a3d'
const gold = '#ffd43b'
const amber = '#f5a524'
const green = '#3dbb63'
const leaf = '#2f9e4f'
const white = '#ffffff'
const brown = '#a0643c'
const cloth = '#3070e0'
const paperLine = '#c3d0e0'

/** A crescent: the circle at (14, 17) radius 10 with the circle at (19.5, 12.5) radius 8 cut away. */
const crescent = (fill: string) => p('M13.69 7.01A10 10 0 1 0 23.73 19.29A8 8 0 0 1 13.69 7.01Z', fill)
/** The part of circle (x, y, r) left after circle (bx, by, br) bites into it. */
function bitten(x: number, y: number, r: number, bx: number, by: number, br: number, fill: string) {
  const dx = bx - x,
    dy = by - y,
    d = Math.hypot(dx, dy)
  const a = (r * r - br * br + d * d) / (2 * d),
    h = Math.sqrt(r * r - a * a)
  const mx = x + (a * dx) / d,
    my = y + (a * dy) / d
  const n = (v: number) => +v.toFixed(2)
  const from = `${n(mx + (h * dy) / d)} ${n(my - (h * dx) / d)}`
  const to = `${n(mx - (h * dy) / d)} ${n(my + (h * dx) / d)}`
  return p(`M${from}A${r} ${r} 0 1 0 ${to}A${br} ${br} 0 0 1 ${from}Z`, fill)
}
const zigzag = (x: number, y: number, w: number, h: number, stroke: string, width: number) =>
  line(`M${x + w * 0.12} ${y}H${x + w}L${x} ${y + h}H${x + w * 0.88}`, stroke, width)
const sparkle = (x: number, y: number, s: number, fill: string) =>
  p(
    `M${x} ${y - s}Q${x + s * 0.25} ${y - s * 0.25} ${x + s} ${y}Q${x + s * 0.25} ${y + s * 0.25} ${x} ${y + s}Q${x - s * 0.25} ${y + s * 0.25} ${x - s} ${y}Q${x - s * 0.25} ${y - s * 0.25} ${x} ${y - s}Z`,
    fill,
  )
const face = [c(16, 16, 11, gold), c(16, 16, 10.5, 'none', { stroke: amber, strokeWidth: 1 })]
const noSign = [
  c(16, 16, 12, 'none', { stroke: '#e8344a', strokeWidth: 2.6 }),
  line('M7.6 7.6L24.4 24.4', '#e8344a', 2.6),
]

export const habitArt = {
  smile: [
    c(16, 16, 12.7, '#fff46f'),
    line('M12.8 10.8V14.2', '#fdc116', 1.6),
    line('M19.2 10.8V14.2', '#fdc116', 1.6),
    line('M9.4 16.6A6.6 6.2 0 0 0 22.6 16.6', '#fdc116', 1.5),
  ],
  grin: [
    ...face,
    line('M10.4 14.2Q12.3 11.4 14.2 14.2', '#5b3a12', 1.8),
    line('M17.8 14.2Q19.7 11.4 21.6 14.2', '#5b3a12', 1.8),
    p('M10 17.4H22Q21.6 24.2 16 24.2Q10.4 24.2 10 17.4Z', '#7a3a12'),
    p('M12.9 21.9Q16 19.8 19.1 21.9Q17.9 24.2 16 24.2Q14.1 24.2 12.9 21.9Z', '#ff6b7a'),
  ],
  water: [
    p('M7.6 4.6H24.4L22.6 26.2Q22.4 27.6 21 27.6H11Q9.6 27.6 9.4 26.2Z', '#e4f6f0'),
    p('M8.4 13.4H23.6L22.4 25.2Q22.2 26.4 21 26.4H11Q9.8 26.4 9.6 25.2Z', '#60aefc'),
    c(16, 17.6, 1.3, white),
    c(17.4, 21.4, 1.1, white),
    c(15.4, 24, 0.8, white),
    line('M7.6 4.6H24.4', white, 1.2),
  ],
  breakfast: [
    p(
      'M10.4 26.2V12.4Q7.4 11 8.2 7.8Q9.2 4.6 13.4 5Q15.8 3.6 19 4.4Q24.6 4.4 25.2 8.6Q25.6 11.2 24 12.4V26.2Z',
      '#fc6c2a',
    ),
    p(
      'M8 26.2V12.4Q5.2 11 6 7.8Q7 4.6 11.4 5Q13.8 3.6 17 4.4Q22.6 4.4 23.2 8.6Q23.6 11.2 22 12.4V26.2Z',
      '#fcf0d2',
    ),
    p(
      'M6.4 17.6Q6.4 11.8 12 11.2Q17.6 10.8 19.8 15Q21.8 19.8 18.6 23.2Q15.2 26.6 10.6 25Q6.4 23.2 6.4 17.6Z',
      white,
    ),
    c(13.2, 18, 3.9, '#fcb424'),
    c(12.1, 16.8, 1.1, '#ffd77a'),
  ],
  rice: [
    p('M5.4 16.4Q5.6 7.4 16 6.8Q26.4 7.4 26.6 16.4Z', white),
    e(11.6, 12.4, 0.9, 0.5, '#e0e0e0'),
    e(16.2, 10, 0.9, 0.5, '#e0e0e0'),
    e(20.4, 12.6, 0.9, 0.5, '#e0e0e0'),
    e(14.4, 14.2, 0.9, 0.5, '#e0e0e0'),
    p('M4.4 16H27.6Q27.2 26.4 16 27Q4.8 26.4 4.4 16Z', '#f86060'),
    p('M4.4 16H27.6Q27.5 18.4 27 19.6H5Q4.5 18.4 4.4 16Z', '#f89090'),
  ],
  banana: [
    p('M14.2 15Q13.4 8.2 15.6 4Q17.2 2.8 18.2 4.4Q19.8 9.4 18.8 15.2Z', '#fcf6ba'),
    p('M17.8 13.4Q22.6 13.8 23.8 18.6Q24.2 21.4 22.8 23Q21.8 19.4 18.6 17.6Z', '#fcc012'),
    p(
      'M6.4 27.4Q6 22.2 10.2 18.6Q12.4 16.6 13.2 13.6L19.2 14.6Q20.6 20.6 16.8 24.2Q12.6 28.2 6.4 27.4Z',
      '#f6e42a',
    ),
    p('M13.4 13.6Q9.4 15.2 9.6 21Q11.4 17.4 14.4 16.6Z', '#fcc012'),
    c(6.6, 27.2, 1, '#5a3a1a'),
  ],
  carrot: [
    p(
      'M21.2 9.2Q25.2 12 22.2 15.2L9 27.2Q7 28.4 6.3 26.8Q5.8 25.7 7 24.2L18.2 10.6Q19.6 8.6 21.2 9.2Z',
      '#f88838',
    ),
    line('M12.2 20.6L14 22.2', '#f86818', 1.2),
    line('M15.6 16.2L17.4 17.8', '#f86818', 1.2),
    line('M9.6 23.8L11 25', '#f86818', 1.2),
    p('M20.4 10Q18.8 4 21.9 3.4Q22.6 7 21.6 10Z', '#20b868'),
    p('M21.6 10.6Q26 5 28.6 7Q25.6 10.2 22.1 11.2Z', '#20b868'),
    p('M20.8 10.2Q14.9 7.2 16.4 4.8Q19.9 6 21.5 9.6Z', '#20b868'),
  ],
  iceCream: [
    p('M10.4 15.6H21.6L16 29Z', '#f8b060'),
    line('M12.2 18L17.8 22.6', '#e0944a', 0.9),
    line('M19.8 18L14.2 22.6', '#e0944a', 0.9),
    c(16, 10.8, 6.2, '#f8f0c8'),
    e(16, 15.6, 7, 2.4, '#f8f0c8'),
    c(13.8, 8.6, 1.4, white, { opacity: 0.8 }),
  ],
  broccoli: [
    p('M13.4 17.6L12.4 27.2Q16 28.6 19.6 27.2L18.6 17.6Z', '#a5d86b'),
    c(10.4, 14.4, 5, leaf),
    c(21.6, 14.4, 5, leaf),
    c(16, 10.4, 5.6, leaf),
    c(16, 16.4, 4.6, leaf),
    c(14, 8.6, 1.6, '#55c56f'),
    c(9, 12.8, 1.4, '#55c56f'),
    c(20.6, 12.4, 1.5, '#55c56f'),
  ],
  soup: [
    line('M12 10.5Q10.4 8.5 12 6.5Q13.6 4.5 12 2.5', white, 1.6),
    line('M17.5 10.5Q15.9 8.5 17.5 6.5Q19.1 4.5 17.5 2.5', white, 1.6),
    p('M4.6 14.6H27.4Q27 25.8 16 26.4Q5 25.8 4.6 14.6Z', blue),
    e(16, 14.6, 11.4, 2.8, orange),
    c(11.6, 14.4, 1.2, green),
    c(18.6, 15, 1.2, '#ffe08a'),
    c(21.6, 14, 1, green),
    line('M6.6 19.6H25.4', white, 1.3, { opacity: 0.8 }),
  ],
  sleep: [
    bitten(11.7, 10.6, 7.2, 15.8, 8.6, 5.1, '#f6e42a'),
    zigzag(8.4, 23.6, 4.2, 4.4, white, 1.6),
    zigzag(13.8, 21.4, 5.6, 5.6, white, 1.8),
    zigzag(20.4, 19.4, 6.2, 6.4, white, 2),
  ],
  moon: [crescent(gold), sparkle(24, 7.6, 2.4, white), sparkle(26.2, 15, 1.5, white)],
  meditate: [
    line('M8.6 24.6Q16 21 23.4 24.6', white, 3.4),
    p('M12.2 12Q16 10.4 19.8 12L20.6 21.4H11.4Z', cloth),
    line('M12.6 13.4Q9.6 17 11.4 21', white, 2.6),
    line('M19.4 13.4Q22.4 17 20.6 21', white, 2.6),
    c(16, 6.8, 3.2, white),
  ],
  run: [
    line('M14.4 19.6L10.2 23.4L7.2 22.2', '#e8e8e8', 3.4),
    line('M15.6 11.4L11.4 14.2L10 13.2', white, 3),
    line('M16.4 20.4L20.6 22.4L21.6 28.4', white, 3.4),
    p('M15 9.4Q17.6 8.4 19.4 10L17.4 19.6Q15.4 21.4 13 19.4Z', cloth),
    line('M18.8 11.8L22.2 14.2L25.8 12.6', white, 3),
    c(18.5, 5, 3.2, white),
  ],
  stretch: [
    line('M15.4 19.8L9.8 21.4L15.6 23.6', white, 3.2),
    line('M16.8 19.8L17.2 29', white, 3.4),
    p('M13.2 9.6Q16 8.4 18.8 9.6L20.4 20.6H11.6Z', cloth),
    line('M13 11.2L8.6 13.6L14 14.6', white, 3),
    line('M19 11.2L23.4 13.6L18 14.6', white, 3),
    c(16.2, 4, 3, white),
  ],
  strength: [
    line('M3 21.6L13 18.4', white, 3.2),
    p('M11.8 16.6L21.8 14Q24.6 13.6 25 16.2L24.6 17.8L13 20.4Z', cloth),
    line('M22.2 16.6L23.6 21.4', white, 3),
    c(27, 12.2, 3, white),
  ],
  cycle: [
    c(7.4, 23, 5.4, 'none', { stroke: white, strokeWidth: 1.1 }),
    c(25.4, 23, 5.4, 'none', { stroke: white, strokeWidth: 1.1 }),
    line('M15.6 17.4H20L18.8 24.2', white, 3),
    p('M12.8 8.6Q15 7.6 16.4 9L16.8 18.4H12.2Z', cloth),
    line('M15.2 11.4L16.2 13.6H22.4', white, 2.8),
    c(14.9, 3.4, 3, white),
  ],
  swim: [
    line('M13.4 17L12.8 9.6L18.8 5.8', white, 3),
    p('M14.6 16.6Q16.8 12.6 20.4 14L22 17.2Z', cloth),
    c(20.8, 11.7, 3, white),
    line('M2.8 19.6Q5.2 17.8 7.6 19.6T12.4 19.6T17.2 19.6T22 19.6T26.8 19.6T29.6 19.2', white, 2),
    line('M2.8 23.6Q5.2 21.8 7.6 23.6T12.4 23.6T17.2 23.6T22 23.6T26.8 23.6T29.6 23.2', white, 2),
  ],
  weights: [
    line('M10.8 13.6Q10.4 5.4 16 5.4Q21.6 5.4 21.2 13.6', '#2b2f3a', 3),
    c(16, 19.4, 8, '#2b2f3a'),
    line('M11.2 16.6Q12.2 13.8 14.8 13.2', '#7d8594', 1.5),
  ],
  book: [
    r(5.2, 4.4, 20.8, 23.6, 1.6, '#4880d8'),
    r(7.6, 5.2, 18, 2.2, 0.8, white),
    r(5.2, 4.4, 2.6, 23.6, 1.2, '#3a6cc0'),
    r(11.2, 10.8, 10, 3.8, 0.6, white),
    line('M13 24.4H19.2', '#a8c8f0', 1.2),
  ],
  pencil: [
    p('M6.6 20.6L17 10.2L21.8 15L11.4 25.4Z', '#f89830'),
    p('M6.6 20.6L17 10.2L18.6 11.8L8.2 22.2Z', '#f8a858'),
    p('M9.8 23.8L20.2 13.4L21.8 15L11.4 25.4Z', '#e07808'),
    p('M17 10.2L19.6 7.6Q21 6.4 22.4 7.8L24.6 10Q26 11.4 24.4 12.8L21.8 15Z', '#f86088'),
    p('M6.6 20.6L11.4 25.4L5 27Z', '#f8e8c8'),
    p('M5.7 24.4L7.6 26.3L5 27Z', ink),
  ],
  notebook: [
    r(7, 3.6, 18.6, 23.8, 1.6, '#f8e078'),
    r(7, 3.6, 18.6, 2.4, 1, white),
    ...[10.4, 13, 15.6, 18.2, 20.8, 23.4].map((y) => line(`M5.8 ${y}H9`, white, 1.1)),
    r(16, 14.2, 11, 5.6, 1.2, '#fff3d6'),
    p(
      'M19.2 18.4L17.6 16.8Q17 15.6 18.2 15.4Q18.9 15.3 19.2 16Q19.5 15.3 20.2 15.4Q21.4 15.6 20.8 16.8Z',
      '#f85068',
    ),
  ],
  money: [
    r(6.6, 8.4, 22.6, 12, 1, '#40b848'),
    r(4.6, 10, 23.6, 12, 1, '#2e9e3a'),
    r(2.6, 11.6, 25.4, 12.2, 1.2, '#40b848'),
    r(4.2, 13.2, 22.2, 9, 0.6, '#f8f8c8'),
    c(15.3, 17.7, 3.2, '#40b848'),
    line(
      'M16.4 15.8Q15.2 15 14.4 15.8Q13.8 16.8 15.3 17.6Q16.8 18.4 16.2 19.4Q15.4 20.4 14.2 19.4M15.3 14.4V21',
      '#f8f8c8',
      0.8,
    ),
    line('M6.4 17.7H9M21.6 17.7H24.2', '#40b848', 1.6),
  ],
  clipboard: [
    r(7.2, 4.6, 18.6, 24.2, 1.2, '#5088f0'),
    r(8.6, 6.2, 15.8, 21, 0.6, white),
    r(13.4, 3.2, 6.4, 3, 0.6, '#3a6cc0'),
    line('M10.8 10.4H22.2M10.8 13H22.2M10.8 15.6H22.2M10.8 18.2H17', '#c0d8f8', 0.9),
    p('M12.8 27.2Q19.6 25.4 24.4 20V27.2Z', '#e0e8f8'),
  ],
  phone: [
    c(11.1, 10.8, 7.2, white),
    p('M6.2 15.4L5.8 21L10.4 17.6Z', white),
    p(
      'M11.1 14.8L7.9 11.6Q6.9 9.6 8.6 8.8Q10.2 8.2 11.1 9.8Q12 8.2 13.6 8.8Q15.3 9.6 14.3 11.6Z',
      '#f87070',
    ),
    p(
      'M24.4 12.6Q27.6 11.8 28.8 15.4Q29.6 21 24 25.4Q18.6 29.2 13 27Q11.2 26.2 12.2 24.6L14.2 22.6Q15.4 21.6 16.8 22.6L18.2 23.4Q21.6 21.6 23.2 18.2L22.4 16.6Q21.6 15 22.8 14Z',
      '#9838f8',
    ),
  ],
  thumb: [
    r(4.6, 14.4, 4.6, 12.4, 1.4, '#463c3c'),
    p(
      'M9.2 15.2L14 10Q15 8.8 15 7Q15 4.8 17 4.8Q19 5 19 7.6L18.6 13H24.4Q26.6 13.2 26.4 15.6L25.2 24.4Q24.8 26.8 22.4 26.8H9.2Z',
      '#fff3d6',
    ),
    line('M17.6 1.6L18 3.8M21.6 1.2L20.6 3.6M24.4 3L22.6 4.6', white, 1.4),
  ],
  words: [
    r(4.6, 6, 22.8, 21.4, 1.2, '#4836cc'),
    r(5.6, 4.6, 10.6, 21, 0.6, white),
    r(16, 4.6, 10.4, 21, 0.6, '#f0f6fc'),
    line('M7.6 11.6L9.6 5.4L11.6 11.6M8.3 9.6H10.9', '#6c72e4', 0.9),
    line('M6.8 17.4H13.4M6.8 19.2H13.4M6.8 21H13.4', '#19c38a', 1.1),
    line('M18.6 7.2H24.6M18.6 9H24.6M18.6 10.8H22', '#19c38a', 1.1),
  ],
  journal: [
    r(6, 6, 15, 20.4, 1.8, white),
    line('M8.6 11H18.4M8.6 14.4H18.4M8.6 17.8H14.4', paperLine, 1.2),
    p('M14.84 19.02L24.56 5.93L27.44 8.07L17.73 21.16Z', blue),
    p('M14.84 19.02L17.73 21.16L14.5 22.5Z', '#ffd9a8'),
    c(14.9, 22.1, 0.7, ink),
  ],
  growth: [
    c(16.1, 10.4, 5.7, white),
    p('M4.8 26.8Q5.4 18.4 14.6 17.4Q19.6 17 21 19.4L16.6 26.8Z', cloth),
    p('M17.4 26.2L25.6 17.4L23.4 15.4L29.4 13.4L28.4 19.8L26.6 18.6L19.6 27.4Z', '#f8e810'),
  ],
  work: [
    p('M3.2 27.6Q3.4 18.6 11.4 16.4H20.6Q28.6 18.6 28.8 27.6Z', '#353535'),
    p('M12.4 16.4L16 27.6L19.6 16.4L21.4 17L18.6 27.6H13.4L10.6 17Z', '#585858'),
    p('M13.6 16.4H18.4L16 27.4Z', white),
    p('M15 16.2H17L17.4 18.2L16.6 25.6L16 27L15.4 25.6L14.6 18.2Z', cloth),
    c(16.4, 9.2, 5.8, white),
  ],
  camera: [
    r(4.6, 7.8, 23.4, 17.2, 1.6, '#f8f0e8'),
    p('M4.6 12.4V9.4Q4.6 7.8 6.2 7.8H8.8L9.6 6.6H13L13.6 7.8H26.4Q28 7.8 28 9.4V12.4Z', '#886858'),
    c(16.6, 17.2, 6.8, '#f8f0e8'),
    c(16.6, 17.2, 6, '#383838'),
    c(16.6, 17.2, 4.2, '#282828'),
    c(16.6, 17.2, 2.4, 'none', { stroke: '#585858', strokeWidth: 0.9 }),
    c(25.2, 10.2, 0.9, '#f85060'),
    line('M7.4 10.2H10.4M11.8 10.2H12.6', '#a88a78', 0.9),
  ],
  eyes: [
    p('M3.4 16Q16 0 28.6 16Q16 32 3.4 16Z', white),
    c(16, 16, 5.6, '#78c0f8'),
    c(16, 16, 2.4, '#4050d0'),
    line(
      'M16 11.4V12.4M16 19.6V20.6M11.4 16H12.4M19.6 16H20.6M12.75 12.75L13.45 13.45M18.55 18.55L19.25 19.25M19.25 12.75L18.55 13.45M13.45 18.55L12.75 19.25',
      white,
      0.7,
    ),
  ],
  tooth: [
    p(
      'M9 7Q12.5 5 16 7Q19.5 5 23 7Q26.5 9.5 24.5 16Q23.5 19.5 23 24Q22.5 27.5 20.5 27Q19 26.5 18.5 22.5Q18 19.5 16 19.5Q14 19.5 13.5 22.5Q13 26.5 11.5 27Q9.5 27.5 9 24Q8.5 19.5 7.5 16Q5.5 9.5 9 7Z',
      white,
    ),
    line('M10.6 10.4Q12.2 9 14 10', '#bcd9f5', 1.4),
  ],
  shower: [
    line('M5.6 31V10Q5.6 4.4 11.6 4.4H13.6Q19.6 4.4 19.6 10.4', cloth, 1.6),
    p('M11.2 19.4Q11.2 10.4 19.6 10.4Q28 10.4 28 19.4Z', cloth),
    r(11.2, 18.2, 16.8, 2, 1, '#084090'),
    c(23.6, 13.4, 0.8, white, { opacity: 0.7 }),
    line('M15.6 23.2L16.2 26.4M20.8 23.2L21.4 26.4M26 23.2L26.6 26.4', white, 1.4),
  ],
  broom: [
    line('M26.6 4.4L18.6 13', '#f8d050', 2.4),
    p('M16.2 10.8L21.4 15.6L19.6 17.6L14.2 12.8Z', '#f8d050'),
    p(
      'M14.6 13.2L19.4 17.4Q17.4 22.4 14.4 27.4L12.4 25.4L13.2 23.4L10.4 24.2L9.8 22.4L11.2 20.4L7.6 21.2L6.8 19.4L9.2 17.4L5.4 17.6L5.2 15.8Q10.4 13.6 14.6 13.2Z',
      '#fff3d6',
    ),
  ],
  bed: [
    r(4, 8, 3, 18.4, 1, brown),
    r(25.6, 20, 2.4, 6.4, 0.8, brown),
    r(6, 21.6, 22, 2.4, 0.8, brown),
    r(6, 16.4, 22, 5.6, 1.4, white),
    r(13, 14.6, 15, 7.4, 2, blue),
    r(7.4, 12.6, 6.2, 4, 2, white),
  ],
  sun: [
    line(
      'M24.6 16H28.4M3.6 16H7.4M16 3.6V7.4M16 24.6V28.4M22.1 22.1L24.8 24.8M9.9 9.9L7.2 7.2M22.1 9.9L24.8 7.2M9.9 22.1L7.2 24.8',
      '#fc8a36',
      1.6,
    ),
    c(16, 16, 6.6, '#fc6630'),
    c(15.3, 15.3, 5.9, '#fc8a36'),
    c(13.8, 13.4, 1.3, white, { opacity: 0.75 }),
  ],
  star: [
    p(
      'M16 4.6L19 12.4L27.2 12.9L20.9 18.1L22.9 26.1L16 21.7L9.1 26.1L11.1 18.1L4.8 12.9L13 12.4Z',
      white,
      { strokeLinejoin: 'round', stroke: white, strokeWidth: 1.6 },
    ),
    p('M20.9 18.1L22.9 26.1L16 21.7L9.1 26.1L11.1 18.1Z', '#f8e0f8'),
    p('M13.6 12.6L20 16.6L13.6 20.6Z', '#c850f8'),
  ],
  tv: [
    line('M13.4 7.6L11.4 3.6M18.6 7.6L20.6 3.6', '#f8d050', 1.8),
    r(4.4, 7.4, 23.2, 18, 2, '#f8d050'),
    r(6, 9, 20, 14.8, 1.4, '#f8a850'),
    r(7.8, 10.6, 16.4, 11.6, 0.8, '#f8f8e8'),
    p('M13.6 13L19.6 16.4L13.6 19.8Z', '#f86050'),
    r(7, 25.4, 2.4, 2, 0.6, '#f8a850'),
    r(22.6, 25.4, 2.4, 2, 0.6, '#f8a850'),
  ],
  game: [
    p(
      'M9 10.6H23Q28 10.6 28.6 17Q29 24 25.6 24.4Q23.6 24.6 21.6 21H10.4Q8.4 24.6 6.4 24.4Q3 24 3.4 17Q4 10.6 9 10.6Z',
      white,
    ),
    line('M7.8 16.6H12.6M10.2 14.2V19', ink, 1.8),
    c(21, 15.4, 1.4, red),
    c(24, 18, 1.4, green),
  ],
  relax: [
    p('M16 4.6Q24.6 4.6 24.6 14.4Q24.6 27.4 16 27.4Q7.4 27.4 7.4 14.4Q7.4 4.6 16 4.6Z', '#f8f0d0'),
    e(12.2, 12.6, 2.4, 1.4, '#f090a0'),
    e(19.8, 12.6, 2.4, 1.4, '#f090a0'),
    r(14.6, 16.6, 2.8, 1.4, 0.7, '#f090a0'),
    e(16, 21.4, 3.4, 1.6, '#f090a0'),
  ],
  walk: [
    line('M15.2 18.4L12 23.6L10.2 27.2', '#e8e8e8', 3.2),
    line('M15.2 11.2L13.2 16.6L14.4 18.6', white, 2.8),
    line('M17 18.6L18.6 23.2L19.2 28', white, 3.2),
    p('M14.6 9.6Q17.2 8.6 18.6 10.6L18.8 19.4L14.4 20.6Z', cloth),
    line('M18.4 11.2L20.6 15.4L23 16.8', white, 2.8),
    c(16.4, 4.6, 3.1, white),
  ],
  scale: [
    r(5.6, 5.4, 21, 21.6, 2.6, '#209888'),
    r(5.6, 5.4, 21, 20.2, 2.6, '#40c8b0'),
    p('M8.4 9.4Q16 5.2 23.6 9.4L22.4 13Q16 10.2 9.6 13Z', white),
    line('M16.4 8.6L17.2 11', '#209888', 0.8),
    c(13, 17.6, 0.9, white),
    c(19, 17.6, 0.9, white),
    line('M14.4 20Q16 21.4 17.6 20', white, 0.9),
  ],
  noSmoking: [
    line('M9 21Q5 16.4 8.6 12.4Q12.4 8.6 9.4 5.6', white, 1.6),
    line('M11.4 19.8Q9.6 16 12 13.6', white, 1.2),
    line('M7.6 23.2L28.4 12.8', '#f8f0c8', 3.4),
    line('M24.4 14.8L28.4 12.8', '#f8d870', 3.4),
    c(22.8, 25, 6.4, 'none', { stroke: '#f85060', strokeWidth: 1.8 }),
    line('M18.3 29.5L27.3 20.5', '#f85060', 1.8),
  ],
  gratitude: [
    p(
      'M16 26.2Q5 19 5.5 12Q6 7 10.8 7Q14 7 16 10.2Q18 7 21.2 7Q26 7 26.5 12Q27 19 16 26.2Z',
      '#ff5a7a',
    ),
    line('M9.4 11.6Q9.9 9.6 12 9.3', white, 1.4, { opacity: 0.85 }),
    sparkle(26.4, 5, 2.2, white),
  ],
  noPhone: [r(10.4, 5.4, 11.2, 21.2, 2.2, ink), r(12, 8, 8, 14.6, 0.8, sky), ...noSign],
  reading: [
    r(5, 21.4, 22, 5, 1.2, blue),
    r(23.4, 22.4, 2.6, 3, 0.4, white),
    r(7, 16, 19, 5, 1.2, red),
    r(22.6, 17, 2.4, 3, 0.4, white),
    r(6, 10.6, 18, 5, 1.2, gold),
    r(20.4, 11.6, 2.6, 3, 0.4, white),
  ],
  thought: [
    c(12, 13, 5, white),
    c(18, 11, 6, white),
    c(22.6, 15.2, 4.6, white),
    c(16, 17, 5, white),
    c(10, 17.4, 3.6, white),
    c(8.6, 24, 1.9, white),
    c(6, 27.6, 1.2, white),
  ],
  target: [
    c(15, 17, 11, white),
    c(15, 17, 8, red),
    c(15, 17, 5, white),
    c(15, 17, 2.2, red),
    line('M15 17L25.4 6.6', ink, 1.8),
    p('M25.4 6.6L24.9 3L27.6 4.4L29 7.1Z', blue),
  ],
} satisfies Record<string, readonly Shape[]>
export type HabitArtName = keyof typeof habitArt

/** Saved habit emoji, without variation selectors, and the art drawn for each. */
const byIcon: Readonly<Record<string, HabitArtName>> = {
  '🙂': 'smile',
  '😄': 'grin',
  '🥛': 'water',
  '🍳': 'breakfast',
  '🍚': 'rice',
  '🍌': 'banana',
  '🥕': 'carrot',
  '🍦': 'iceCream',
  '🥦': 'broccoli',
  '🍲': 'soup',
  '😴': 'sleep',
  '🌙': 'moon',
  '🧘': 'meditate',
  '🏃': 'run',
  '🤸': 'stretch',
  '🙆': 'stretch',
  '💪': 'strength',
  '🚴': 'cycle',
  '🏊': 'swim',
  '🏋': 'weights',
  '📘': 'book',
  '✏': 'pencil',
  '📒': 'notebook',
  '💰': 'money',
  '📋': 'clipboard',
  '📞': 'phone',
  '☎': 'phone',
  '👍': 'thumb',
  '📖': 'words',
  '✍': 'journal',
  '📈': 'growth',
  '👔': 'work',
  '📷': 'camera',
  '👀': 'eyes',
  '🦷': 'tooth',
  '🚿': 'shower',
  '🧹': 'broom',
  '🛏': 'bed',
  '☀': 'sun',
  '⭐': 'star',
  '📺': 'tv',
  '🎮': 'game',
  '💆': 'relax',
  '🚶': 'walk',
  '⚖': 'scale',
  '🚭': 'noSmoking',
  '🙏': 'gratitude',
  '📵': 'noPhone',
  '📚': 'reading',
  '💭': 'thought',
  '🎯': 'target',
}
/** The art for a saved icon, or undefined to keep drawing the icon's own text. */
export function habitArtFor(icon: string): HabitArtName | undefined {
  const key = icon.replaceAll(String.fromCharCode(0xfe0f), '')
  return Object.hasOwn(byIcon, key) ? byIcon[key] : undefined
}
