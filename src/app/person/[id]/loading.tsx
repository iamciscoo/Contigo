import { AppShell } from "@/components/AppShell";

export default function PersonDetailLoading() {
  return (
    <AppShell showBack>
      <div className="mx-auto max-w-[1520px] space-y-8 px-4 sm:px-6 lg:px-12">
        <div className="glass-panel flex flex-col gap-6 rounded-3xl p-6 sm:flex-row">
          <div className="mx-auto aspect-[2/3] w-40 shrink-0 animate-pulse rounded-2xl bg-white/[0.08] sm:mx-0 sm:w-48" />
          <div className="flex-1 space-y-4">
            <div className="h-6 w-28 animate-pulse rounded-full bg-white/[0.1]" />
            <div className="h-10 w-64 max-w-full animate-pulse rounded-xl bg-white/[0.12]" />
            <div className="space-y-2">
              <div className="h-3.5 w-full animate-pulse rounded-full bg-white/[0.07]" />
              <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-white/[0.07]" />
              <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-white/[0.07]" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.06]"
            />
          ))}
        </div>
      </div>
    </AppShell>
  );
}
