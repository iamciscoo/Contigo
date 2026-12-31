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
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-white drop-shadow sm:text-xl">
          {title}
        </h2>
        {activeProviderId && onSelectProvider && (
          <button
            type="button"
            onClick={() => onSelectProvider(undefined)}
            className="btn-tactile text-xs font-medium text-[#95ff50] hover:text-[#c9ffab]"
          >
            Clear provider
          </button>
        )}
      </div>

      <div className="rail-mask -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-12 lg:px-12">
        <div className="no-scrollbar flex gap-4 overflow-x-auto py-2 sm:gap-5">
          {providers.map((provider) => {
            const active = activeProviderId === provider.id;
            const iconUrl = `https://image.tmdb.org/t/p/w185${provider.logoPath}`;
            const tileContent = (
              <>
                <span
                  className={`provider-tile relative block h-[68px] w-[68px] overflow-hidden rounded-2xl border shadow-lg shadow-black/40 sm:h-[78px] sm:w-[78px] ${
                    active
                      ? "border-[#95ff50] ring-2 ring-[#95ff50]/55"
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
                    active ? "text-[#95ff50]" : "text-white/70"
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
                  type="button"
                  onClick={() =>
                    onSelectProvider(active ? undefined : provider.id)
                  }
                  className="btn-tactile flex shrink-0 flex-col items-center focus:outline-none"
                >
                  {tileContent}
                </button>
              );
            }

            return (
              <Link
                key={provider.id}
                href={`/explore?provider=${provider.id}`}
                className="btn-tactile flex shrink-0 flex-col items-center focus:outline-none"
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
