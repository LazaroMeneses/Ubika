import { cn } from '@/utils/cn';
import type { UbikaLogoVariant } from './assets';

interface UbikaMarkProps {
  variant?: UbikaLogoVariant;
  /** Backwards-compatible shorthand for compact icon rendering */
  compact?: boolean;
  /** Optional height class, e.g. 'h-8' */
  sizeClassName?: string;
  className?: string;
}

function SymbolPaths({
  uColor,
  nodeColor,
}: {
  uColor: string;
  nodeColor: string;
}) {
  return (
    <>
      <path
        d="M22 17 V49 C22 65 32 75 47 75 H53 C68 75 78 65 78 49 V17"
        fill="none"
        stroke={uColor}
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M50 55 V62"
        stroke={nodeColor}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="50" cy="51" r="6.5" fill={nodeColor} />
    </>
  );
}

/**
 * Official UBIKA Brand Mark built faithfully from `ubika_brand_package`:
 * Geometric U monogram + knowledge node + lowercase Manrope wordmark.
 * Rendered inline as crisp vector SVG so the loaded Manrope webfont applies
 * cleanly at every resolution without flicker, while matching `public/brand/`.
 */
export function UbikaMark({
  variant,
  compact = false,
  sizeClassName,
  className,
}: UbikaMarkProps) {
  const resolvedVariant: UbikaLogoVariant =
    variant ?? (compact ? 'app-icon-dark' : 'primary-horizontal');

  if (resolvedVariant === 'symbol') {
    return (
      <svg
        viewBox="0 0 100 100"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="ubika"
        className={cn('shrink-0 select-none', sizeClassName ?? 'h-8 w-8', className)}
      >
        <SymbolPaths uColor="#101827" nodeColor="#3B82F6" />
      </svg>
    );
  }

  if (resolvedVariant === 'app-icon' || resolvedVariant === 'app-icon-dark') {
    const isDark = resolvedVariant === 'app-icon-dark';
    return (
      <svg
        viewBox="0 0 100 100"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="ubika"
        className={cn('shrink-0 select-none', sizeClassName ?? 'h-8 w-8', className)}
      >
        <rect
          x="2"
          y="2"
          width="96"
          height="96"
          rx="24"
          fill={isDark ? '#101827' : '#F8FAFC'}
          stroke={isDark ? 'none' : '#E2E8F0'}
          strokeWidth={isDark ? undefined : '2'}
        />
        <SymbolPaths
          uColor={isDark ? '#F8FAFC' : '#101827'}
          nodeColor={isDark ? '#60A5FA' : '#3B82F6'}
        />
      </svg>
    );
  }

  if (resolvedVariant === 'wordmark') {
    return (
      <svg
        viewBox="0 0 260 115"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="ubika"
        className={cn('shrink-0 select-none w-auto', sizeClassName ?? 'h-7', className)}
      >
        <text
          x="8"
          y="92"
          fill="#101827"
          fontFamily="Manrope, Inter, Arial, sans-serif"
          fontSize="88"
          fontWeight="700"
          letterSpacing="-4"
        >
          ubika
        </text>
      </svg>
    );
  }

  if (resolvedVariant === 'stacked') {
    return (
      <svg
        viewBox="0 0 100 150"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="ubika"
        className={cn('shrink-0 select-none w-auto', sizeClassName ?? 'h-20', className)}
      >
        <SymbolPaths uColor="#101827" nodeColor="#3B82F6" />
        <text
          x="50"
          y="132"
          textAnchor="middle"
          fill="#101827"
          fontFamily="Manrope, Inter, Arial, sans-serif"
          fontSize="42"
          fontWeight="700"
          letterSpacing="-2"
        >
          ubika
        </text>
      </svg>
    );
  }

  // Horizontal lockups: primary-horizontal, reverse-horizontal, monochrome-dark, monochrome-white
  const palette = {
    'primary-horizontal': { u: '#101827', node: '#3B82F6', text: '#101827' },
    'reverse-horizontal': { u: '#F8FAFC', node: '#60A5FA', text: '#F8FAFC' },
    'monochrome-dark': { u: '#101827', node: '#101827', text: '#101827' },
    'monochrome-white': { u: '#F8FAFC', node: '#F8FAFC', text: '#F8FAFC' },
  }[resolvedVariant];

  return (
    <svg
      viewBox="16 26 355 104"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="ubika"
      className={cn('shrink-0 select-none w-auto', sizeClassName ?? 'h-8', className)}
    >
      <g transform="translate(18 32) scale(0.95)">
        <SymbolPaths uColor={palette.u} nodeColor={palette.node} />
      </g>
      <text
        x="126"
        y="104"
        fill={palette.text}
        fontFamily="Manrope, Inter, Arial, sans-serif"
        fontSize="78"
        fontWeight="700"
        letterSpacing="-4"
      >
        ubika
      </text>
    </svg>
  );
}
