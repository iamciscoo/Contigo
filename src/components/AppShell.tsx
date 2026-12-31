"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ClockCounterClockwise,
  Compass,
  FilmSlate,
  GearSix,
  Heart,
  House,
  List,
  MagnifyingGlass,
  Television,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { loadLocalProfile, type LocalProfile } from "@/lib/client-id";

interface AppShellProps {
  children: ReactNode;
  initialQuery?: string;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof House;
  matchPrefix?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { href: "/", label: "Home", icon: House },
  { href: "/explore", label: "Explore", icon: Compass, matchPrefix: true },
  { href: "/explore?type=movie", label: "Movies", icon: FilmSlate },
  { href: "/explore?type=tv", label: "Series", icon: Television },
];

const SECONDARY_NAV: NavItem[] = [
  { href: "/party", label: "Watch Party", icon: UsersThree, matchPrefix: true },
  { href: "/favorites", label: "Favourites", icon: Heart },
  {
    href: "/continue",
    label: "Continue Watching",
    icon: ClockCounterClockwise,
  },
];

export function AppShell({ children, initialQuery = "" }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profile, setProfile] = useState<LocalProfile | null>(null);

  useEffect(() => {
    setProfile(loadLocalProfile());
  }, []);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(
      trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : "/explore"
    );
    setMobileOpen(false);
  }

  function isActive(item: NavItem) {
    if (item.href.includes("?")) return false;
    if (item.href === "/") return pathname === "/";
    return item.matchPrefix
      ? pathname.startsWith(item.href)
      : pathname === item.href;
  }

  const initials = (profile?.displayName ?? "C")
    .split(/\s+/)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <Link
          href="/"
          className="mb-7 flex items-center gap-3 px-2 py-1 focus:outline-none"
          onClick={() => setMobileOpen(false)}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#112430] ring-1 ring-[#2bf0e3]/30">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M17.5 7.2A6.5 6.5 0 1 0 17.5 16.8"
                stroke="#2bf0e3"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <circle cx="17.5" cy="12" r="2.4" fill="#2bf0e3" />
            </svg>
          </span>
          <span className="text-[21px] font-bold tracking-tight text-white">
            Contigo
          </span>
        </Link>

        <nav className="space-y-1.5" aria-label="Primary navigation">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? "nav-pill-active text-white"
                    : "bg-[#101c26]/70 text-slate-300 hover:bg-[#152532] hover:text-white"
                }`}
              >
                <Icon
                  size={18}
                  weight={active ? "fill" : "regular"}
                  className={active ? "text-[#2bf0e3]" : "text-slate-400"}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="my-5 border-t border-white/[0.06]" />

        <nav className="space-y-1.5" aria-label="Library and party">
          {SECONDARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? "nav-pill-active text-white"
                    : "bg-[#101c26]/70 text-slate-300 hover:bg-[#152532] hover:text-white"
                }`}
              >
                <Icon
                  size={18}
                  weight={active ? "fill" : "regular"}
                  className={active ? "text-[#2bf0e3]" : "text-slate-400"}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <Link
        href="/settings"
        onClick={() => setMobileOpen(false)}
        className={`mt-6 flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
          pathname === "/settings"
            ? "nav-pill-active text-white"
            : "bg-[#101c26]/70 text-slate-300 hover:bg-[#152532] hover:text-white"
        }`}
      >
        <GearSix
          size={18}
          weight={pathname === "/settings" ? "fill" : "regular"}
          className={
            pathname === "/settings" ? "text-[#2bf0e3]" : "text-slate-400"
          }
        />
        <span>Settings</span>
      </Link>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-[#091016] text-[#edf4f7]">
      <div className="mx-auto flex min-h-[100dvh] max-w-[1600px]">
        {/* Desktop sidebar */}
        <aside className="hidden w-[228px] shrink-0 border-r border-white/[0.06] bg-[#0c151d] lg:block">
          <div className="sticky top-0 h-[100dvh] overflow-y-auto">
            {navContent}
          </div>
        </aside>

        {/* Mobile sidebar drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 w-[256px] bg-[#0c151d] shadow-2xl ring-1 ring-white/10">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
              >
                <X size={20} />
              </button>
              {navContent}
            </aside>
          </div>
        )}

        {/* Main workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-4 border-b border-white/[0.05] bg-[#091016]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="flex flex-1 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#111d27] text-slate-200 hover:bg-[#162634] lg:hidden"
              >
                <List size={20} />
              </button>

              <form
                onSubmit={handleSearch}
                className="relative w-full max-w-[440px]"
              >
                <MagnifyingGlass
                  size={17}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search for films, series, or TMDB titles..."
                  aria-label="Search movies and series"
                  className="h-11 w-full rounded-full border border-white/[0.07] bg-[#101c26] pl-11 pr-4 text-sm text-white placeholder:text-slate-400 focus:border-[#2bf0e3]/60 focus:outline-none"
                />
              </form>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/party"
                className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-[#2bf0e3]/35 bg-[#112730] px-4 text-sm font-semibold text-[#2bf0e3] transition hover:bg-[#173540]"
              >
                <UsersThree size={17} weight="fill" />
                <span className="hidden sm:inline">Watch Party</span>
              </Link>

              <Link
                href="/settings"
                className="flex items-center gap-2.5 rounded-full border border-white/[0.07] bg-[#101c26] py-1.5 pl-1.5 pr-3.5 transition hover:border-white/15"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#2bf0e3] to-[#11999e] text-xs font-bold text-[#071519]">
                  {initials}
                </span>
                <div className="hidden text-left leading-tight sm:block">
                  <p className="max-w-[120px] truncate text-xs font-semibold text-white">
                    {profile?.displayName ?? "Viewer"}
                  </p>
                  <p className="text-[11px] text-slate-400">Synced profile</p>
                </div>
              </Link>
            </div>
          </header>

          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
