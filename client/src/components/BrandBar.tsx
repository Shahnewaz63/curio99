import { ArrowLeft } from "lucide-react";

/** Slim top bar for secondary pages (track order, success, 404), matching the storefront header. */
export default function BrandBar({ backLabel = "হোমপেজ" }: { backLabel?: string }) {
  return (
    <header className="sticky top-0 z-50 border-b border-[#d6e8df]/80 bg-white/90 backdrop-blur-xl">
      <div className="container flex h-[60px] items-center justify-between sm:h-[70px]">
        <a href="/" className="flex items-center gap-2" aria-label="Curio হোমপেজ">
          <img src="/images/logo.png" alt="" className="h-8 w-7 object-contain sm:h-10 sm:w-9" />
          <span className="font-display text-[22px] font-extrabold leading-none tracking-[-.04em] text-[#10322a] sm:text-[26px]">Curio</span>
        </a>
        <a href="/" className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[14px] font-semibold text-[#0f6b53] transition hover:bg-[#eaf6f0] sm:text-[15px]">
          <ArrowLeft className="h-4 w-4" /> {backLabel}
        </a>
      </div>
    </header>
  );
}
