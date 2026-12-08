/**
 * ui/icons.tsx
 *
 * Sediment's own icon set: simple 24×24 line drawings with a consistent
 * 1.8 stroke and rounded joins, drawn for this app rather than taken from an
 * icon font. Transport glyphs (play, pause, skip) are filled so they read at
 * a glance.
 */

import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';

import { COLORS } from '@/ui/theme';

/** Names of every icon in the set. */
export type IconName =
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'shuffle'
  | 'repeat'
  | 'repeat-one'
  | 'home'
  | 'library'
  | 'tools'
  | 'settings'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'plus'
  | 'queue'
  | 'lyrics'
  | 'video'
  | 'metronome'
  | 'timer'
  | 'speed'
  | 'close'
  | 'wave'
  | 'merge'
  | 'tuner'
  | 'chords'
  | 'transpose'
  | 'more';

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

/** Draws one icon. */
export function Icon({ name, size = 24, color = COLORS.textPrimary }: IconProps) {
  const stroke = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {renderShape(name, color, stroke)}
    </Svg>
  );
}

function renderShape(name: IconName, color: string, stroke: object) {
  switch (name) {
    case 'play':
      return <Path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z" fill={color} />;
    case 'pause':
      return (
        <>
          <Rect x={6} y={4.5} width={4} height={15} rx={1} fill={color} />
          <Rect x={14} y={4.5} width={4} height={15} rx={1} fill={color} />
        </>
      );
    case 'next':
      return (
        <>
          <Polygon points="5,5 15,12 5,19" fill={color} />
          <Rect x={16.5} y={5} width={2.5} height={14} rx={1} fill={color} />
        </>
      );
    case 'previous':
      return (
        <>
          <Polygon points="19,5 9,12 19,19" fill={color} />
          <Rect x={5} y={5} width={2.5} height={14} rx={1} fill={color} />
        </>
      );
    case 'shuffle':
      return (
        <>
          <Path d="M3 7h3.5c2 0 3 1 4.2 2.8l2.6 4.4C14.5 16 15.5 17 17.5 17H21" {...stroke} />
          <Path d="M3 17h3.5c1.4 0 2.3-.5 3.1-1.4M14.4 8.4C15.2 7.5 16.1 7 17.5 7H21" {...stroke} />
          <Path d="M18.5 4.5 21 7l-2.5 2.5M18.5 14.5 21 17l-2.5 2.5" {...stroke} />
        </>
      );
    case 'repeat':
    case 'repeat-one':
      return (
        <>
          <Path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7H19M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5" {...stroke} />
          <Path d="M16.5 4.5 19 7l-2.5 2.5M7.5 19.5 5 17l2.5-2.5" {...stroke} />
          {name === 'repeat-one' && <Path d="M11.2 10.6 12.4 10v4" {...stroke} />}
        </>
      );
    case 'home':
      return <Path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" {...stroke} />;
    case 'library':
      return (
        <>
          <Line x1={5} y1={4} x2={5} y2={20} {...stroke} />
          <Line x1={9.5} y1={4} x2={9.5} y2={20} {...stroke} />
          <Path d="m14 4.6 4.6 15" {...stroke} />
        </>
      );
    case 'wave':
      // Five bars of a level meter: listening / analysis.
      return (
        <>
          <Line x1={4} y1={10} x2={4} y2={14} {...stroke} />
          <Line x1={8} y1={6} x2={8} y2={18} {...stroke} />
          <Line x1={12} y1={3.5} x2={12} y2={20.5} {...stroke} />
          <Line x1={16} y1={7.5} x2={16} y2={16.5} {...stroke} />
          <Line x1={20} y1={10.5} x2={20} y2={13.5} {...stroke} />
        </>
      );
    case 'merge':
      // Two paths joining into one: combine ideas.
      return (
        <>
          <Path d="M6 4v4a6 6 0 0 0 6 6h0a6 6 0 0 1 6 6" {...stroke} />
          <Path d="M18 4v4a6 6 0 0 1-6 6" {...stroke} />
          <Line x1={12} y1={14} x2={12} y2={20.5} {...stroke} />
        </>
      );
    case 'tools':
    case 'metronome':
      return (
        <>
          <Path d="M9.2 3.5h5.6L19 20H5L9.2 3.5Z" {...stroke} />
          <Line x1={12} y1={16} x2={16.5} y2={7} {...stroke} />
          <Line x1={7.5} y1={16} x2={16.5} y2={16} {...stroke} />
        </>
      );
    case 'settings':
      return (
        <>
          <Line x1={4} y1={7} x2={20} y2={7} {...stroke} />
          <Line x1={4} y1={17} x2={20} y2={17} {...stroke} />
          <Circle cx={9} cy={7} r={2.2} fill={COLORS.background} {...stroke} />
          <Circle cx={15} cy={17} r={2.2} fill={COLORS.background} {...stroke} />
        </>
      );
    case 'chevron-down':
      return <Path d="m6 9 6 6 6-6" {...stroke} />;
    case 'chevron-left':
      return <Path d="m15 6-6 6 6 6" {...stroke} />;
    case 'chevron-right':
      return <Path d="m9 6 6 6-6 6" {...stroke} />;
    case 'plus':
      return <Path d="M12 5v14M5 12h14" {...stroke} />;
    case 'close':
      return <Path d="M6 6l12 12M18 6 6 18" {...stroke} />;
    case 'queue':
      return <Path d="M4 6h12M4 11h12M4 16h7M16 14.5v5l4-2.5-4-2.5Z" {...stroke} />;
    case 'lyrics':
      return <Path d="M5 5h14v10H10l-5 4V5Z M8.5 9h7M8.5 12h4" {...stroke} />;
    case 'tuner':
      // A dial with a needle.
      return (
        <>
          <Path d="M3.5 16a8.5 8.5 0 0 1 17 0" {...stroke} />
          <Line x1={12} y1={16} x2={15.5} y2={9.5} {...stroke} />
          <Line x1={12} y1={7.5} x2={12} y2={9} {...stroke} />
          <Line x1={5.5} y1={12} x2={6.8} y2={12.8} {...stroke} />
          <Line x1={18.5} y1={12} x2={17.2} y2={12.8} {...stroke} />
        </>
      );
    case 'chords':
      // A chord box: strings, frets and three dots.
      return (
        <>
          <Rect x={5} y={4} width={14} height={16} rx={1.5} {...stroke} />
          <Path d="M9.7 4v16M14.3 4v16M5 9.3h14M5 14.6h14" {...stroke} />
          <Circle cx={9.7} cy={11.9} r={1.6} fill={color} />
          <Circle cx={14.3} cy={6.7} r={1.6} fill={color} />
          <Circle cx={19} cy={17.3} r={1.6} fill={color} />
        </>
      );
    case 'transpose':
      // Up and down arrows.
      return <Path d="M8 19V5m0 0L4.5 8.5M8 5l3.5 3.5M16 5v14m0 0-3.5-3.5M16 19l3.5-3.5" {...stroke} />;
    case 'video':
      return (
        <>
          <Rect x={3} y={6} width={13} height={12} rx={2} {...stroke} />
          <Path d="m16 10.5 5-3v9l-5-3" {...stroke} />
        </>
      );
    case 'timer':
      return (
        <>
          <Circle cx={12} cy={13} r={7.5} {...stroke} />
          <Path d="M12 9v4l2.5 2M10 2.5h4" {...stroke} />
        </>
      );
    case 'speed':
      return <Path d="M4.5 17a8 8 0 1 1 15 0M12 13l4-4" {...stroke} />;
    case 'more':
      return (
        <>
          <Circle cx={5.5} cy={12} r={1.6} fill={color} />
          <Circle cx={12} cy={12} r={1.6} fill={color} />
          <Circle cx={18.5} cy={12} r={1.6} fill={color} />
        </>
      );
  }
}
