/** Ridge above a tarn. The reflection doubles as lines of a document. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="6" fill="#0E6B63" />
      <path d="M5.5 17.5 12.4 8.2a.9.9 0 0 1 1.45 0l3.1 4.2 2-2.7a.9.9 0 0 1 1.45 0l6.1 7.8z" fill="#F7F5F0" />
      <path d="M5.5 19.9h21M9 23.1h14M12.5 26.3h7" stroke="#BFE3DC" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="leading-tight">
        <span className="block text-[0.9375rem] font-semibold tracking-[0.02em] text-white">Tarnfield</span>{' '}
        <span className="block text-2xs text-navy-text">Underwriting Intelligence</span>
      </span>
    </span>
  );
}
