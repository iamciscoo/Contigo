export function ContigoLogo({
  size = 36,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width={size}
        height={size}
        viewBox="0 0 256 256"
        role="img"
        aria-label="Contigo"
        className="shrink-0 drop-shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
      >
        <rect x="0" y="0" width="256" height="256" rx="56" fill="#181326" />
        <path
          fill="#FFFFFF"
          d="M 63.94 121 A 72.8 72.8 0 0 1 187.88 76.52 A 15.4 15.4 0 0 1 166.1 98.3 A 42 42 0 0 0 94.99 121 H 63.94 Z"
        />
        <path
          fill="#FFFFFF"
          d="M 94.99 135 A 42 42 0 0 0 166.1 157.7 A 15.4 15.4 0 0 1 187.88 179.48 A 72.8 72.8 0 0 1 63.94 135 H 94.99 Z"
        />
        <path
          fill="#95FF50"
          d="M 122.4 107 A 7 7 0 0 1 132.9 100.94 L 169.27 121.94 A 7 7 0 0 1 169.27 134.06 L 132.9 155.06 A 7 7 0 0 1 122.4 149 Z"
        />
      </svg>
      {showWordmark && (
        <span className="text-[19px] font-extrabold tracking-[-0.03em] text-white drop-shadow">
          Contigo
        </span>
      )}
    </span>
  );
}
