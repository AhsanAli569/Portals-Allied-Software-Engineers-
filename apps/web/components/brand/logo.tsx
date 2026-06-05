"use client";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  size?: number;
  withText?: boolean;
  textColor?: "navy" | "white";
};

export function Logo({ className, size = 40, withText = false, textColor = "navy" }: Props) {
  return (
    <div className={cn("inline-flex items-center gap-3", className)}>
      <LogoMark size={size} />
      {withText && (
        <span
          className={cn(
            "font-extrabold leading-none tracking-tight",
            textColor === "white" ? "text-white" : "text-[#0B1F4B]",
          )}
          style={{ fontSize: size * 0.42 }}
        >
          <span className="block">ALLIED SOFTWARE</span>
          <span className="block">ENGINEERS</span>
        </span>
      )}
    </div>
  );
}

/**
 * LogoMark
 *
 * Renders the company logo. By default it reads `/logo.png` from `public/`
 * (drop your file at `apps/web/public/logo.png` — also supports
 * `/logo.svg` if you change the path here). Falls back to an inline SVG
 * mark if the image fails to load.
 */
export function LogoMark({ size = 40 }: { size?: number }) {
  // Using a plain <img> (not next/image) so the fallback logic below is
  // straightforward and we don't have to configure remote loaders.
  return (
    <span
      className="inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="Allied Software Engineers"
        width={size}
        height={size}
        style={{ width: size, height: size, objectFit: "contain" }}
        onError={(e) => {
          // If /logo.png is missing, swap in the inline SVG fallback.
          const target = e.currentTarget;
          const parent = target.parentElement;
          if (!parent) return;
          target.style.display = "none";
          if (parent.querySelector("[data-logo-fallback]")) return;
          parent.insertAdjacentHTML(
            "beforeend",
            `<svg data-logo-fallback width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-label="Allied Software Engineers">
              <rect width="100" height="100" rx="20" fill="#1E73E8" />
              <path d="M50 20 L80 80 H66 L50 46 L34 80 H20 Z" fill="white" />
              <rect x="36" y="60" width="28" height="8" rx="2" fill="white" />
              <path d="M62 70 Q74 72 70 80 L60 80 Q66 76 60 72 Z" fill="white" />
            </svg>`,
          );
        }}
      />
    </span>
  );
}
