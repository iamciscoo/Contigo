import { AppShell } from "@/components/AppShell";

export default function PartyRoomLoading() {
  return (
    <AppShell showBack>
      <div className="mx-auto max-w-[1520px] space-y-5 px-4 pb-6 sm:px-6 lg:px-12">
        <div className="h-16 animate-pulse rounded-2xl bg-white/[0.07]" />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <div className="aspect-video min-h-[310px] w-full animate-pulse rounded-3xl bg-white/[0.07] sm:min-h-[380px] lg:min-h-[540px]" />
            <div className="h-28 animate-pulse rounded-3xl bg-white/[0.06]" />
          </div>
          <div className="h-[500px] animate-pulse rounded-3xl bg-white/[0.06] xl:h-[620px]" />
        </div>
      </div>
    </AppShell>
  );
}
