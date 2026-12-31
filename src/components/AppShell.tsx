"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Compass,
  GearSix,
  Heart,
  House,
  MagnifyingGlass,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { ContigoLogo } from "./ContigoLogo";
import { loadLocalProfile, type LocalProfile } from "@/lib/client-id";

interface AppShellProps {
  children: ReactNode;
  initialQuery?: string;
  ambientBackdropPath?: string | null;
  fullBleedTop?: boolean;
  showBack?: boolean;
}

const DESKTOP_TABS = [
  { href: "/", label: "Home" },
  { href: "/explore?type=movie", label: "Movies", matchPath: "/explore" },
  { href: "/explore?type=tv", label: "Shows" },
  { href: "/party", label: "Watch Party", matchPrefix: true },
  { href: "/favorites", label: "My List" },
];

const MOBILE_DOCK = [
  { href: "/", label: "Home", icon: House },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/party", label: "Party", icon: UsersThree, matchPrefix: true },
  { href: "/favorites", label: "My List", icon: Heart },
  { href: "/settings", label: "Settings", icon: GearSix },
];

export function AppShell({
  children,
  initialQuery = "",
  ambientBackdropPath = null,
  fullBleedTop = false,
  showBack = false,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(Boolean(initialQuery));
  const [query, setQuery] = useState(initialQuery);
  const [profile, setProfile] = useState<LocalProfile | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setProfile(loadLocalProfile());
  }, []);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && searchOpen) {
        setSearchOpen(false);
      }
      if (
        e.key === "/" &&
        !searchOpen &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen]);

  function handleSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(
      trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : "/explore"
    );
    setSearchOpen(false);
  }

  function isTabActive(tab: (typeof DESKTOP_TABS)[number]) {
    if (tab.href.includes("?")) return false;
    if (tab.href === "/") return pathname === "/";
    if (tab.matchPrefix) return pathname.startsWith(tab.href);
    return pathname === tab.href;
  }

  const ambientUrl = ambientBackdropPath
    ? `https://image.tmdb.org/t/p/w780${ambientBackdropPath}`
    : null;

  const initials = (profile?.displayName ?? "C")
    .split(/\s+/)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative min-h-[100dvh] bg-[#07060d] text-[#f4f4f8]">
      {/* CineJoy-style dynamic ambient bleed: rich blurred backdrop bathing the full page */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#07060d]"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_18%_8%,rgba(22,86,44,0.34),transparent_65%),radial-gradient(ellipse_70%_55%_at_84%_12%,rgba(74,56,128,0.36),transparent_65%),radial-gradient(ellipse_80%_50%_at_50%_100%,rgba(29,23,40,0.65),transparent_70%)]" />
        {ambientUrl && (
          <Image
            key={ambientUrl}
            src={ambientUrl}
            alt=""
            fill
            sizes="100vw"
            className="scale-[1.28] object-cover opacity-55 blur-[76px] saturate-150 transition-opacity duration-500"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#07060d]/35 via-[#0a0812]/55 to-[#08060f]/75" />
      </div>

      {/* Fixed Top Navigation */}
      <header className="fixed inset-x-0 top-0 z-40 px-4 py-3.5 sm:px-6 lg:px-12">
        <div className="mx-auto flex max-w-[1520px] items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {showBack && (
              <button
                type="button"
                onClick={() => router.back()}
                aria-label="Go back"
                className="glass-pill btn-tactile inline-flex h-10 w-10 items-center justify-center rounded-full text-white hover:bg-white/15"
              >
                <ArrowLeft size={18} weight="bold" />
              </button>
            )}
            <Link
              href="/"
              className="btn-tactile inline-flex items-center rounded-full py-1 pr-2 focus:outline-none"
            >
              <ContigoLogo size={38} />
            </Link>
          </div>

          {/* Desktop floating glassmorphic navigation pill */}
          <div className="hidden items-center gap-2.5 lg:flex">
            <nav
              aria-label="Primary navigation"
              className="glass-pill flex items-center gap-1 rounded-full p-1.5"
            >
              {DESKTOP_TABS.map((tab) => {
                const active = isTabActive(tab);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`btn-tactile rounded-full px-4 py-1.5 text-sm font-medium ${
                      active
                        ? "bg-white font-semibold text-[#07070b] shadow-sm"
                        : "text-white/75 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}

              <span className="mx-1 h-4 w-px bg-white/15" aria-hidden="true" />

              <button
                type="button"
                aria-label="Search movies and series"
                onClick={() => setSearchOpen((v) => !v)}
                className={`btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full ${
                  searchOpen
                    ? "bg-white text-[#07070b]"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <MagnifyingGlass size={16} weight="bold" />
              </button>

              <Link
                href="/settings"
                aria-label="Settings"
                className={`btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full ${
                  pathname === "/settings"
                    ? "bg-white text-[#07070b]"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <GearSix size={16} weight="bold" />
              </Link>
            </nav>

            <Link
              href="/settings"
              title={profile?.displayName ?? "Profile"}
              className="glass-pill btn-tactile flex h-11 items-center gap-2 rounded-full pl-1.5 pr-3.5 text-xs font-semibold text-white hover:bg-white/12"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#95ff50] text-[11px] font-extrabold text-[#071104]">
                {initials}
              </span>
              <span className="max-w-[96px] truncate">
                {profile?.displayName ?? "Viewer"}
              </span>
            </Link>
          </div>

          {/* Mobile top-right search trigger */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              aria-label="Search"
              onClick={() => setSearchOpen((v) => !v)}
              className="glass-pill btn-tactile inline-flex h-10 w-10 items-center justify-center rounded-full text-white"
            >
              <MagnifyingGlass size={17} weight="bold" />
            </button>
          </div>
        </div>

        {/* Origin-aware floating glass search bar */}
        {searchOpen && (
          <div className="mx-auto mt-3 flex max-w-[1520px] justify-end">
            <form
              onSubmit={handleSearch}
              className="popover-enter glass-pill flex w-full max-w-md origin-top-right items-center gap-2 rounded-full px-4 py-2"
            >
              <MagnifyingGlass
                size={17}
                className="shrink-0 text-white/60"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search movies, series, or actors..."
                aria-label="Search movies and series"
                className="h-8 flex-1 bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="btn-tactile rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <X size={15} />
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main
        className={`pb-24 lg:pb-14 ${fullBleedTop ? "" : "pt-24 sm:pt-28"}`}
      >
        {children}
      </main>

      {/* Mobile Floating Glass Dock */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-sm lg:hidden"
      >
        <div className="glass-pill flex h-15 items-center justify-around rounded-full px-2">
          {MOBILE_DOCK.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : item.matchPrefix
                  ? pathname.startsWith(item.href)
                  : pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                className={`btn-tactile flex h-11 w-11 items-center justify-center rounded-full ${
                  active
                    ? "bg-white text-[#07070b]"
                    : "text-white/70 hover:text-white"
                }`}
              >
                <Icon size={20} weight={active ? "fill" : "regular"} />
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
