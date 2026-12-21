import Svg, { Circle, Ellipse, Path, Rect, type SvgProps } from 'react-native-svg'
import { habitArt, type Shape } from './habits-art'

type Props = Omit<SvgProps, 'color' | 'strokeWidth'> & {
  art?: string
  size?: number
  /** Sent to every icon by the UI helpers; the art keeps its own colours and line weights. */
  color?: unknown
  strokeWidth?: unknown
}

/** Draws a habit's art from `habits-art.ts`, named by the icon node's `art` prop. */
export default function HabitArt({
  art,
  size = 24,
  color: _color,
  strokeWidth: _width,
  ...rest
}: Props) {
  const shapes: readonly Shape[] | undefined =
    art !== undefined && Object.hasOwn(habitArt, art)
      ? habitArt[art as keyof typeof habitArt]
      : undefined
  if (shapes === undefined) return null
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" {...rest}>
      {shapes.map(([tag, props], i) => {
        switch (tag) {
          case 'path':
            return <Path key={i} {...props} />
          case 'circle':
            return <Circle key={i} {...props} />
          case 'ellipse':
            return <Ellipse key={i} {...props} />
          case 'rect':
            return <Rect key={i} {...props} />
        }
      })}
    </Svg>
  )
}
