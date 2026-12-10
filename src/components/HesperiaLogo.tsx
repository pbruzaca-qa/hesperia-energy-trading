type HesperiaLogoProps = {
  variant?: "hero" | "header" | "mark";
  className?: string;
};

export function HesperiaLogo({
  variant = "mark",
  className = "",
}: HesperiaLogoProps) {
  const iconClass =
    variant === "hero"
      ? "h-32 w-32 sm:h-36 sm:w-36 drop-shadow-[0_10px_16px_rgba(15,23,42,0.14)]"
      : variant === "header"
        ? "h-7 w-7 shrink-0"
        : "h-8 w-8 shrink-0";

  const mark = (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${iconClass} text-ink-primary ${variant === "mark" ? className : ""}`}
    >
      {/* Upper winged chevron */}
      <path
        d="M32 13.5L38.5 28.5L58 37L39.5 33L32 27L24.5 33L6 37L25.5 28.5L32 13.5Z"
        fill="currentColor"
      />
      {/* Lower inverted diamond forming the 4-point negative spark */}
      <path
        d="M32 32.5L38 35.5L32 50.5L26 35.5L32 32.5Z"
        fill="currentColor"
      />
    </svg>
  );

  if (variant === "mark") {
    return mark;
  }

  if (variant === "hero") {
    return (
      <div className={`inline-flex flex-col items-center ${className}`}>
        {mark}
        <div
          aria-hidden="true"
          className="mt-1 h-2 w-24 rounded-full bg-ink-primary/10 blur-[5px]"
        />
        <div className="mt-4 text-center">
          <h1 className="text-2xl font-medium tracking-[0.28em] text-ink-primary sm:text-3xl">
            HESPERIA
          </h1>
          <p className="mt-1.5 text-[11px] font-medium tracking-[0.26em] text-ink-secondary">
            ENERGY &amp; TRADING
          </p>
        </div>
      </div>
    );
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {mark}
      <span className="leading-none text-left">
        <span className="block text-sm font-medium tracking-[0.2em] text-ink-primary">
          HESPERIA
        </span>
        <span className="mt-0.5 block text-[9px] font-medium tracking-[0.22em] text-ink-secondary">
          ENERGY &amp; TRADING
        </span>
      </span>
    </span>
  );
}