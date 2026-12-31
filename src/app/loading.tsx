export default function RootLoading() {
  return (
    <div className="min-h-[100dvh] bg-[#0b0912] px-4 pt-24 sm:px-6 lg:px-12">
      <div className="mx-auto max-w-[1520px] space-y-8">
        <div className="h-[52dvh] animate-pulse rounded-3xl bg-white/[0.06]" />
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-[74px] w-[74px] shrink-0 animate-pulse rounded-2xl bg-white/[0.07]"
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.06]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
