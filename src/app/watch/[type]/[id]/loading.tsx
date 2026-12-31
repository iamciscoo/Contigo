import { AppShell } from "@/components/AppShell";

export default function WatchSoloLoading() {
  return (
    <AppShell showBack>
      <div className="mx-auto max-w-[1440px] space-y-5 px-4 pb-6 sm:px-6 lg:px-12">
        <div className="h-16 animate-pulse rounded-2xl bg-white/[0.07]" />
        <div className="aspect-video min-h-[310px] w-full animate-pulse rounded-3xl bg-white/[0.07] sm:min-h-[380px] lg:min-h-[580px]" />
      </div>
    </AppShell>
  );
}
