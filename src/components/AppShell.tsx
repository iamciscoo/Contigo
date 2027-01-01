"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  FilmSlate,
  GearSix,
  Heart,
  House,
  MagnifyingGlass,
  Television,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { ContigoLogo } from "./ContigoLogo";
import { MobileGlassDock } from "./MobileGlassDock";
import { ScrollProgressBar } from "./ScrollProgressBar";
import {
  loadLocalProfile,
  PROFILE_UPDATED_EVENT,
  type LocalProfile,
} from "@/lib/client-id";
import { initPwaInstallListener } from "@/lib/pwa-install";

interface AppShellProps {
  children: ReactNode;
  initialQuery?: string;
  ambientBackdropPath?: string | null;
  fullBleedTop?: boolean;
  showBack?: boolean;
}

const DESKTOP_TABS = [
  { href: "/", label: "Home", icon: House },
  { href: "/explore?type=movie", label: "Movies", icon: FilmSlate, queryType: "movie" },
  { href: "/explore?type=tv", label: "Shows", icon: Television, queryType: "tv" },
  { href: "/party", label: "Watch Party", icon: UsersThree, matchPrefix: true },
  { href: "/favorites", label: "My List", icon: Heart },
] as const;

// Deterministic projector-beam dust motes (avoids hydration mismatch).
const AMBIENT_MOTES = [
  { left: "8%", top: "18%", size: 3, dur: "16s", delay: "0s", dx: "16px", dy: "-24px" },
  { left: "19%", top: "44%", size: 4, dur: "21s", delay: "-4s", dx: "-14px", dy: "-18px" },
  { left: "31%", top: "28%", size: 2, dur: "15s", delay: "-7s", dx: "18px", dy: "16px" },
  { left: "44%", top: "62%", size: 3, dur: "19s", delay: "-2s", dx: "-12px", dy: "-26px" },
  { left: "58%", top: "22%", size: 4, dur: "23s", delay: "-9s", dx: "12px", dy: "20px" },
  { left: "71%", top: "49%", size: 3, dur: "17s", delay: "-5s", dx: "-18px", dy: "-20px" },
  { left: "83%", top: "30%", size: 2, dur: "20s", delay: "-11s", dx: "10px", dy: "-16px" },
  { left: "92%", top: "66%", size: 3, dur: "18s", delay: "-3s", dx: "-16px", dy: "14px" },
  { left: "24%", top: "78%", size: 2, dur: "22s", delay: "-6s", dx: "14px", dy: "-20px" },
  { left: "65%", top: "82%", size: 3, dur: "16s", delay: "-8s", dx: "-10px", dy: "-24px" },
];

// Persists last pill clip across Next.js App Router page transitions so the white pill glides smoothly between pages.
let lastPillState: { clip: string; index: number; updatedAt: number } | null =
  null;

function resolveActiveTabIndex(
  pathname: string,
  exploreType: string | null
): number {
  return DESKTOP_TABS.findIndex((tab) => {
    if ("queryType" in tab) {
      return pathname === "/explore" && exploreType === tab.queryType;
    }
    if (tab.href === "/") return pathname === "/";
    if ("matchPrefix" in tab && tab.matchPrefix) {
      return pathname.startsWith(tab.href);
    }
    return pathname === tab.href;
  });
}

function DesktopNavTabs() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeIndex = resolveActiveTabIndex(pathname, searchParams.get("type"));

  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const [clipInset, setClipInset] = useState<string>(
    "inset(0px 100% 0px 0px round 9999px)"
  );
  const [animatePill, setAnimatePill] = useState(false);
  const [visible, setVisible] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const hasPaintedRef = useRef(false);

  // Clear optimistic pending selection once the route catches up.
  useEffect(() => {
    setPendingIndex(null);
  }, [pathname, searchParams]);

  const activeIndex = pendingIndex !== null ? pendingIndex : routeIndex;

  const computeClipForIndex = useCallback((idx: number): string | null => {
    const track = trackRef.current;
    const target = idx >= 0 ? tabRefs.current[idx] : null;
    if (!track || !target) return null;
    const left = target.offsetLeft;
    const right = Math.max(
      0,
      track.clientWidth - (target.offsetLeft + target.offsetWidth)
    );
    return `inset(0px ${right}px 0px ${left}px round 9999px)`;
  }, []);

  useLayoutEffect(() => {
    const targetClip = computeClipForIndex(activeIndex);
    if (!targetClip) {
      setVisible(false);
      return;
    }

    if (!hasPaintedRef.current) {
      hasPaintedRef.current = true;
      const shouldGlideFromPrevious =
        lastPillState !== null &&
        lastPillState.index !== activeIndex &&
        Date.now() - lastPillState.updatedAt < 1500;

      if (shouldGlideFromPrevious && lastPillState) {
        setAnimatePill(false);
        setClipInset(lastPillState.clip);
        setVisible(true);
        const raf = requestAnimationFrame(() => {
          setAnimatePill(true);
          setClipInset(targetClip);
          lastPillState = {
            clip: targetClip,
            index: activeIndex,
            updatedAt: Date.now(),
          };
        });
        return () => cancelAnimationFrame(raf);
      }

      setAnimatePill(false);
      setClipInset(targetClip);
      setVisible(true);
      lastPillState = {
        clip: targetClip,
        index: activeIndex,
        updatedAt: Date.now(),
      };
      return;
    }

    setAnimatePill(true);
    setClipInset(targetClip);
    setVisible(true);
    lastPillState = {
      clip: targetClip,
      index: activeIndex,
      updatedAt: Date.now(),
    };
  }, [activeIndex, computeClipForIndex]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const updated = computeClipForIndex(activeIndex);
      if (updated) {
        setAnimatePill(false);
        setClipInset(updated);
        lastPillState = {
          clip: updated,
          index: activeIndex,
          updatedAt: Date.now(),
        };
      }
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [activeIndex, computeClipForIndex]);

  return (
    <div ref={trackRef} className="relative flex items-center gap-1">
      {DESKTOP_TABS.map((tab, idx) => {
        const Icon = tab.icon;
        const active = idx === activeIndex;
        return (
          <Link
            key={tab.href}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            href={tab.href}
            prefetch={false}
            onClick={() => {
              if (idx !== activeIndex) {
                setPendingIndex(idx);
              }
            }}
            aria-current={active ? "page" : undefined}
            className="nav-tab-link btn-tactile relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold text-white/80"
          >
            <Icon size={15} weight="regular" className="shrink-0" />
            <span>{tab.label}</span>
          </Link>
        );
      })}

      {/* Hardware-accelerated clip-path active pill overlay for seamless icon + text color glide */}
      <div
        aria-hidden="true"
        style={{
          clipPath: clipInset,
          opacity: visible ? 1 : 0,
        }}
        className={`nav-pill-clip pointer-events-none absolute inset-0 z-20 flex items-center gap-1 rounded-full bg-white text-[#07070b] shadow-sm ${
          animatePill ? "nav-pill-animate" : ""
        }`}
      >
        {DESKTOP_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <span
              key={tab.href}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold"
            >
              <Icon size={15} weight="fill" className="shrink-0" />
              <span>{tab.label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function DesktopNavTabsFallback({ pathname }: { pathname: string }) {
  const activeIndex = resolveActiveTabIndex(pathname, null);
  return (
    <div className="relative flex items-center gap-1">
      {DESKTOP_TABS.map((tab, idx) => {
        const Icon = tab.icon;
        const active = idx === activeIndex;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            prefetch={false}
            className={`btn-tactile inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold ${
              active
                ? "bg-white text-[#07070b] shadow-sm"
                : "text-white/80 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon
              size={15}
              weight={active ? "fill" : "regular"}
              className="shrink-0"
            />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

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
  const [scrolled, setScrolled] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    initPwaInstallListener();
    setProfile(loadLocalProfile());
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<LocalProfile>).detail;
      setProfile(detail ?? loadLocalProfile());
    };
    const onStorage = () => setProfile(loadLocalProfile());
    window.addEventListener(PROFILE_UPDATED_EVENT, onUpdated);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PROFILE_UPDATED_EVENT, onUpdated);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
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
    <div className="relative min-h-[100dvh] text-[#f6f6fa]">
      {/* Luminous CineJoy-style ambient backdrop bleed */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#120e1c]"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_18%_10%,rgba(186,58,114,0.42),transparent_68%),radial-gradient(ellipse_75%_60%_at_84%_14%,rgba(116,74,158,0.48),transparent_68%),radial-gradient(ellipse_90%_55%_at_50%_95%,rgba(84,58,42,0.38),transparent_72%)]" />
        {ambientUrl && (
          <Image
            key={ambientUrl}
            src={ambientUrl}
            alt=""
            fill
            sizes="100vw"
            className="scale-[1.24] object-cover opacity-75 blur-[64px] brightness-[0.84] saturate-[1.35] transition-opacity duration-700"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/32 to-black/52" />

        {/* Subtle drifting projector dust motes */}
        <div className="absolute inset-0 overflow-hidden">
          {AMBIENT_MOTES.map((mote, i) => (
            <span
              key={i}
              style={
                {
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  "--mote-dur": mote.dur,
                  "--mote-delay": mote.delay,
                  "--mote-dx": mote.dx,
                  "--mote-dy": mote.dy,
                } as CSSProperties
              }
              className="cinema-mote absolute rounded-full bg-white/75 shadow-[0_0_8px_rgba(255,255,255,0.65)]"
            />
          ))}
        </div>
      </div>

      {/* GSAP ScrollTrigger Top Reading Progress Hairline */}
      <ScrollProgressBar />

      {/* Fixed Top Navigation (safe-area aware so iPhone Add-to-Home-Screen never collides with clock/Dynamic Island) */}
      <header
        className={`header-bar fixed inset-x-0 top-0 z-40 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 lg:px-12 ${
          scrolled
            ? "bg-gradient-to-b from-[#0b0912]/88 via-[#0b0912]/55 to-transparent pb-2.5 pt-[calc(env(safe-area-inset-top)+0.625rem)]"
            : "pb-3.5 pt-[calc(env(safe-area-inset-top)+0.875rem)]"
        }`}
      >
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
              prefetch={false}
              className="btn-tactile inline-flex items-center rounded-full py-1 pr-2 focus:outline-none"
            >
              <ContigoLogo size={38} />
            </Link>
          </div>

          <div className="hidden items-center gap-2.5 lg:flex">
            <nav
              aria-label="Primary navigation"
              className="glass-pill flex items-center gap-1 rounded-full p-1.5"
            >
              <Suspense fallback={<DesktopNavTabsFallback pathname={pathname} />}>
                <DesktopNavTabs />
              </Suspense>

              <span className="mx-1 h-4 w-px bg-white/18" aria-hidden="true" />

              <button
                type="button"
                aria-label="Search movies and series"
                onClick={() => setSearchOpen((v) => !v)}
                className={`btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full ${
                  searchOpen
                    ? "bg-white text-[#07070b]"
                    : "text-white/85 hover:bg-white/12 hover:text-white"
                }`}
              >
                <MagnifyingGlass size={16} weight="bold" />
              </button>

              <Link
                href="/settings"
                prefetch={false}
                aria-label="Settings"
                className={`btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-full ${
                  pathname === "/settings"
                    ? "bg-white text-[#07070b]"
                    : "text-white/85 hover:bg-white/12 hover:text-white"
                }`}
              >
                <GearSix size={16} weight="bold" />
              </Link>
            </nav>

            <Link
              href="/settings"
              prefetch={false}
              title={profile?.displayName ?? "Profile"}
              className="glass-pill btn-tactile flex h-11 items-center gap-2 rounded-full pl-1.5 pr-3.5 text-xs font-semibold text-white hover:bg-white/15"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF5C93] text-[11px] font-extrabold text-[#16050c]">
                {initials}
              </span>
              <span className="max-w-[96px] truncate">
                {profile?.displayName ?? "Viewer"}
              </span>
            </Link>
          </div>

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

        {searchOpen && (
          <div className="mx-auto mt-3 flex max-w-[1520px] justify-end">
            <form
              onSubmit={handleSearch}
              className="popover-enter glass-pill flex w-full max-w-md origin-top-right items-center gap-2 rounded-full px-4 py-2"
            >
              <MagnifyingGlass size={17} className="shrink-0 text-white/65" />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search movies, series, or actors..."
                aria-label="Search movies and series"
                className="h-8 min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-white/50 focus:outline-none sm:text-sm"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="btn-tactile rounded-full p-1 text-white/65 hover:bg-white/12 hover:text-white"
              >
                <X size={15} />
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Main Content sits cleanly at z-10 above the luminous ambient layer */}
      <main
        className={`relative z-10 pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-12 ${
          fullBleedTop
            ? ""
            : "pt-[calc(5rem+env(safe-area-inset-top))] sm:pt-[calc(84px+env(safe-area-inset-top))]"
        }`}
      >
        {children}
      </main>

      {/* Mobile Floating Glass Dock */}
      <MobileGlassDock />
    </div>
  );
}
