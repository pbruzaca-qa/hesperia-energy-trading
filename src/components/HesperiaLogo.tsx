type HesperiaLogoProps = {
  className?: string;
};

export function HesperiaLogo({ className = "h-6 w-6" }: HesperiaLogoProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Top V-flap of the kibisis */}
      <path
        d="M20 6H44L48.5 16.5L32 22.5L15.5 16.5L20 6Z"
        fill="currentColor"
      />

      {/* Left upper strap & buckle */}
      <path d="M17.5 9.5L13.5 21.8L16.2 22.4L18.2 17.5L17.5 9.5Z" fill="currentColor" />
      <rect x="9.5" y="23.8" width="10" height="4.2" rx="0.8" fill="currentColor" />
      <path d="M11 30L15.2 30L8.8 37.5L11 30Z" fill="currentColor" />

      {/* Right upper strap & buckle (mirrored) */}
      <path d="M46.5 9.5L50.5 21.8L47.8 22.4L45.8 17.5L46.5 9.5Z" fill="currentColor" />
      <rect x="44.5" y="23.8" width="10" height="4.2" rx="0.8" fill="currentColor" />
      <path d="M53 30L48.8 30L55.2 37.5L53 30Z" fill="currentColor" />

      {/* Hexagonal pouch body with negative-space flame */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M18 20.5L32 25.5L46 20.5L46.6 22.2H43V29.5H49.2L54.5 39L47 53.5L32 58.5L17 53.5L9.5 39L14.8 29.5H21V22.2H17.4L18 20.5ZM32 46L26.5 49.5L23.5 43.5L25.5 34L29 37.5L30.8 29.5L36.5 36.5L36.2 40.5L39.5 38L40.5 43.5L37.5 49.5L32 46Z"
        fill="currentColor"
      />
    </svg>
  );
}