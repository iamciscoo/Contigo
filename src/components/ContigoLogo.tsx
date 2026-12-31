export function ContigoLogo({
  size = 38,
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
        <rect x="0" y="0" width="256" height="256" rx="56" fill="#141020" />
        <path
          fill="#95FF50"
          d="M 53.12 90.56 V 79.04 A 20.16 20.16 0 0 1 73.28 58.88 H 110.72 L 79.04 90.56 Z M 123.68 58.88 H 166.88 L 135.2 90.56 H 92 Z M 179.84 58.88 H 182.72 A 20.16 20.16 0 0 1 202.88 79.04 V 90.56 H 148.16 Z"
        />
        <path
          fill="#FFFFFF"
          fillRule="evenodd"
          d="M 53.12 99.2 H 202.88 V 176.96 A 20.16 20.16 0 0 1 182.72 197.12 H 73.28 A 20.16 20.16 0 0 1 53.12 176.96 Z M 112.16 130.88 A 5.76 5.76 0 0 1 120.8 125.89 L 150.73 143.17 A 5.76 5.76 0 0 1 150.73 153.15 L 120.8 170.43 A 5.76 5.76 0 0 1 112.16 165.44 Z"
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
