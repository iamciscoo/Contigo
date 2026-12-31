import { AppShell } from "@/components/AppShell";

export default function TitleDetailLoading() {
  return (
    <AppShell fullBleedTop showBack>
      <div className="space-y-8">
        <div className="flex min-h-[68dvh] items-end bg-gradient-to-b from-white/[0.05] to-transparent">
          <div className="mx-auto w-full max-w-[1520px] space-y-4 px-4 pb-10 pt-28 sm:px-6 lg:px-12">
            <div className="h-6 w-36 animate-pulse rounded-full bg-white/[0.1]" />
            <div className="h-12 w-72 max-w-full animate-pulse rounded-2xl bg-white/[0.12]" />
            <div className="h-4 w-96 max-w-full animate-pulse rounded-full bg-white/[0.07]" />
            <div className="flex gap-3 pt-2">
              <div className="h-12 w-44 animate-pulse rounded-full bg-white/[0.16]" />
              <div className="h-12 w-32 animate-pulse rounded-full bg-white/[0.08]" />
            </div>
          </div>
        </div>
        <div className="mx-auto max-w-[1520px] space-y-6 px-4 sm:px-6 lg:px-12">
          <div className="h-24 animate-pulse rounded-3xl bg-white/[0.06]" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.06]"
              />
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
