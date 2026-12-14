export function TitleLockup() {
  return (
    <svg
      viewBox="0 0 640 148"
      className="w-full max-w-[540px] h-auto select-none"
      role="img"
      aria-label="Volt Breaker"
    >
      <defs>
        <linearGradient id="vb-cyan-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="50%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id="vb-accent-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="52%" stopColor="#F43F8E" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
        <filter id="vb-glow" x="-15%" y="-25%" width="130%" height="150%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Geometric prism brick emblem */}
      <g transform="translate(320, 22)">
        <polygon
          points="-78,0 -52,-9 52,-9 78,0 52,9 -52,9"
          fill="#0C1426"
          stroke="url(#vb-accent-grad)"
          strokeWidth="2"
        />
        <rect x="-36" y="-2.5" width="22" height="5" rx="1.5" fill="#22D3EE" />
        <rect x="-10" y="-2.5" width="20" height="5" rx="1.5" fill="#F59E0B" />
        <rect x="14" y="-2.5" width="22" height="5" rx="1.5" fill="#F43F8E" />
      </g>

      {/* Primary Wordmark */}
      <text
        x="320"
        y="94"
        textAnchor="middle"
        fontFamily="'Chakra Petch', system-ui, sans-serif"
        fontWeight="700"
        fontSize="68"
        letterSpacing="6"
        fill="url(#vb-cyan-grad)"
        filter="url(#vb-glow)"
      >
        VOLT BREAKER
      </text>

      {/* Subtle architectural underline rule with diamond node */}
      <line
        x1="108"
        y1="116"
        x2="296"
        y2="116"
        stroke="rgba(34, 211, 238, 0.45)"
        strokeWidth="1.5"
      />
      <polygon points="320,108 328,116 320,124 312,116" fill="#F43F8E" />
      <line
        x1="344"
        y1="116"
        x2="532"
        y2="116"
        stroke="rgba(244, 63, 142, 0.45)"
        strokeWidth="1.5"
      />

      {/* Quiet sub-label */}
      <text
        x="320"
        y="142"
        textAnchor="middle"
        fontFamily="'JetBrains Mono', monospace"
        fontWeight="500"
        fontSize="12"
        letterSpacing="4"
        fill="#94A3B8"
      >
        MULTI-BALL · TWIN LASERS · BOSS EVERY 5 STAGES
      </text>
    </svg>
  );
}

export function LifeIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="20"
      height="10"
      viewBox="0 0 20 10"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1"
        y="1.5"
        width="18"
        height="7"
        rx="3.5"
        fill={active ? '#0E1B30' : '#0B1020'}
        stroke={active ? '#22D3EE' : '#334155'}
        strokeWidth="1.5"
      />
      {active && <rect x="5" y="4" width="10" height="2" rx="1" fill="#67E8F9" />}
    </svg>
  );
}

export function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      {muted ? (
        <>
          <line x1="22" y1="9" x2="16" y2="15" />
          <line x1="16" y1="9" x2="22" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </>
      )}
    </svg>
  );
}

export function PauseIcon({ paused }: { paused: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paused ? (
        <polygon points="6 4 20 12 6 20 6 4" />
      ) : (
        <>
          <rect x="6" y="4" width="4" height="16" />
          <rect x="14" y="4" width="4" height="16" />
        </>
      )}
    </svg>
  );
}
