import React, { useId } from 'react';

interface PrecisionDialProps {
  size?: number;
  outerProgress: number; // 0..1 (Full block or gap countdown)
  innerProgress?: number; // 0..1 (50/10 sub-cycle)
  outerColor: string;
  innerColor?: string;
  showInner?: boolean;
  children: React.ReactNode;
}

export const PrecisionDial: React.FC<PrecisionDialProps> = ({
  size = 320,
  outerProgress,
  innerProgress = 0,
  outerColor,
  innerColor,
  showInner = true,
  children,
}) => {
  const rawId = useId();
  const glowId = `dial-glow-${rawId.replace(/:/g, '')}`;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.44;
  const innerR = size * 0.375;
  const tickOuterR = size * 0.485;
  const tickInnerR = size * 0.468;

  const clampedOuter = Number.isFinite(outerProgress) ? Math.max(0, Math.min(1, outerProgress)) : 0;
  const clampedInner = Number.isFinite(innerProgress) ? Math.max(0, Math.min(1, innerProgress)) : 0;

  const outerCircumference = 2 * Math.PI * outerR;
  const outerDashOffset = outerCircumference * (1 - clampedOuter);

  const innerCircumference = 2 * Math.PI * innerR;
  const innerDashOffset = innerCircumference * (1 - clampedInner);

  // Head marker position on outer ring
  const outerAngle = (clampedOuter * 360 - 90) * (Math.PI / 180);
  const headX = cx + outerR * Math.cos(outerAngle);
  const headY = cy + outerR * Math.sin(outerAngle);

  const ticks = Array.from({ length: 60 }, (_, i) => {
    const isMajor = i % 5 === 0;
    const rad = ((i * 6 - 90) * Math.PI) / 180;
    const r1 = isMajor ? tickInnerR - size * 0.008 : tickInnerR;
    return {
      i,
      isMajor,
      x1: cx + r1 * Math.cos(rad),
      y1: cy + r1 * Math.sin(rad),
      x2: cx + tickOuterR * Math.cos(rad),
      y2: cy + tickOuterR * Math.sin(rad),
    };
  });

  return (
    <div
      className="relative flex items-center justify-center select-none mx-auto"
      style={{ width: size, height: size, maxWidth: '100%', aspectRatio: '1 / 1' }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Precision radial ticks */}
        {ticks.map((t) => (
          <line
            key={t.i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke="currentColor"
            className={t.isMajor ? 'text-[var(--text-muted)] opacity-55' : 'text-[var(--text-muted)] opacity-20'}
            strokeWidth={t.isMajor ? 1.8 : 1}
            strokeLinecap="round"
          />
        ))}

        {/* Outer track */}
        <circle
          cx={cx}
          cy={cy}
          r={outerR}
          fill="none"
          stroke="var(--accent-ring-track)"
          strokeWidth={Math.max(7, size * 0.025)}
        />

        {/* Outer active progress */}
        <circle
          cx={cx}
          cy={cy}
          r={outerR}
          fill="none"
          stroke={outerColor}
          strokeWidth={Math.max(7, size * 0.025)}
          strokeLinecap="round"
          strokeDasharray={outerCircumference}
          strokeDashoffset={outerDashOffset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: 'stroke-dashoffset 0.8s linear, stroke 0.4s ease' }}
        />

        {/* Head needle dot */}
        {clampedOuter > 0.005 && (
          <circle
            cx={headX}
            cy={headY}
            r={Math.max(4, size * 0.015)}
            fill={outerColor}
            filter={`url(#${glowId})`}
          />
        )}

        {/* Inner 50/10 sub-cycle ring */}
        {showInner && (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke="var(--accent-ring-track)"
              strokeWidth={Math.max(4, size * 0.013)}
              strokeDasharray="4 4"
            />
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke={innerColor || outerColor}
              strokeOpacity={0.85}
              strokeWidth={Math.max(4, size * 0.013)}
              strokeLinecap="round"
              strokeDasharray={innerCircumference}
              strokeDashoffset={innerDashOffset}
              transform={`rotate(-90 ${cx} ${cy})`}
              style={{ transition: 'stroke-dashoffset 0.8s linear, stroke 0.4s ease' }}
            />
          </>
        )}
      </svg>

      {/* Center Content */}
      <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
        {children}
      </div>
    </div>
  );
};
