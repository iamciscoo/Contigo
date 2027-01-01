"use client";

import Image from "next/image";
import Link from "next/link";
import type { ProviderItem } from "@/lib/types";

interface ProviderStripProps {
  providers: ProviderItem[];
  activeProviderId?: number;
  onSelectProvider?: (providerId?: number) => void;
  title?: string;
}

export function ProviderStrip({
  providers,
  activeProviderId,
  onSelectProvider,
  title = "Browse by Provider",
}: ProviderStripProps) {
  if (providers.length === 0) return null;

  return (
    <section>
      <div data-gsap-heading="" className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-white drop-shadow sm:text-xl">
          {title}
        </h2>
        {activeProviderId && onSelectProvider && (
          <button
            type="button"
            onClick={() => onSelectProvider(undefined)}
            className="btn-tactile text-xs font-medium text-[#FF5C93] hover:text-[#ffb3cd]"
          >
            Clear provider
          </button>
        )}
      </div>

      <div className="rail-mask -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-12 lg:px-12">
        <div className="no-scrollbar touch-rail flex gap-4 overflow-x-auto py-2 sm:gap-5">
          {providers.map((provider) => {
            const active = activeProviderId === provider.id;
            const iconUrl = `https://image.tmdb.org/t/p/w185${provider.logoPath}`;
            const tileContent = (
              <>
                <span
                  className={`provider-tile relative block h-[68px] w-[68px] overflow-hidden rounded-2xl border shadow-lg shadow-black/40 sm:h-[78px] sm:w-[78px] ${
                    active
                      ? "border-[#FF5C93] ring-2 ring-[#FF5C93]/55"
                      : "border-white/18 bg-black/30"
                  }`}
                >
                  <Image
                    src={iconUrl}
                    alt={provider.name}
                    fill
                    sizes="84px"
                    className="object-cover"
                  />
                </span>
                <span
                  className={`mt-2 line-clamp-2 max-w-[78px] text-center text-[11px] font-medium leading-tight ${
                    active ? "text-[#FF5C93]" : "text-white/70"
                  }`}
                >
                  {provider.name}
                </span>
              </>
            );

            if (onSelectProvider) {
              return (
                <button
                  key={provider.id}
                  data-gsap-item=""
                  type="button"
                  onClick={() =>
                    onSelectProvider(active ? undefined : provider.id)
                  }
                  className="btn-tactile flex shrink-0 snap-start flex-col items-center focus:outline-none"
                >
                  {tileContent}
                </button>
              );
            }

            return (
              <Link
                key={provider.id}
                data-gsap-item=""
                href={`/explore?provider=${provider.id}`}
                prefetch={false}
                className="btn-tactile flex shrink-0 snap-start flex-col items-center focus:outline-none"
              >
                {tileContent}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
