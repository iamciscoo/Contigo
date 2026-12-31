import { AppShell } from "@/components/AppShell";

export default function ExploreLoading() {
  return (
    <AppShell>
      <div className="mx-auto max-w-[1520px] space-y-7 px-4 sm:px-6 lg:px-12">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-2">
            <div className="h-9 w-44 animate-pulse rounded-2xl bg-white/[0.09]" />
            <div className="h-4 w-72 animate-pulse rounded-full bg-white/[0.06]" />
          </div>
          <div className="h-11 w-full animate-pulse rounded-full bg-white/[0.07] sm:w-80" />
        </div>
        <div className="flex gap-4 overflow-hidden py-1">
          {Array.from({ length: 9 }).map((_, i) => (
            <div
              key={i}
              className="h-[72px] w-[72px] shrink-0 animate-pulse rounded-2xl bg-white/[0.07]"
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.07]"
            />
          ))}
        </div>
      </div>
    </AppShell>
  );
}
