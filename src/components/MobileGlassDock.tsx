"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Compass,
  GearSix,
  Heart,
  House,
  UsersThree,
} from "@phosphor-icons/react";

const MOBILE_DOCK = [
  { href: "/", label: "Home", icon: House },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/party", label: "Party", icon: UsersThree, matchPrefix: true },
  { href: "/favorites", label: "My List", icon: Heart },
  { href: "/settings", label: "Settings", icon: GearSix },
] as const;

let lastMobilePillState: {
  clip: string;
  index: number;
  updatedAt: number;
} | null = null;

function resolveMobileIndex(pathname: string): number {
  return MOBILE_DOCK.findIndex((item) => {
    if (item.href === "/") return pathname === "/";
    if ("matchPrefix" in item && item.matchPrefix) {
      return pathname.startsWith(item.href);
    }
    return pathname === item.href;
  });
}

export function MobileGlassDock() {
  const pathname = usePathname();
  const routeIndex = resolveMobileIndex(pathname);

  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const [clipInset, setClipInset] = useState<string>(
    "inset(0px 100% 0px 0px round 9999px)"
  );
  const [animatePill, setAnimatePill] = useState(false);
  const [visible, setVisible] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const hasPaintedRef = useRef(false);

  useEffect(() => {
    setPendingIndex(null);
  }, [pathname]);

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
        lastMobilePillState !== null &&
        lastMobilePillState.index !== activeIndex &&
        Date.now() - lastMobilePillState.updatedAt < 1500;

      if (shouldGlideFromPrevious && lastMobilePillState) {
        setAnimatePill(false);
        setClipInset(lastMobilePillState.clip);
        setVisible(true);
        const raf = requestAnimationFrame(() => {
          setAnimatePill(true);
          setClipInset(targetClip);
          lastMobilePillState = {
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
      lastMobilePillState = {
        clip: targetClip,
        index: activeIndex,
        updatedAt: Date.now(),
      };
      return;
    }

    setAnimatePill(true);
    setClipInset(targetClip);
    setVisible(true);
    lastMobilePillState = {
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
        lastMobilePillState = {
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
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-3 bottom-[max(0.875rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md lg:hidden"
    >
      <div className="glass-pill rounded-full p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)]">
        <div ref={trackRef} className="relative grid grid-cols-5 items-center">
          {MOBILE_DOCK.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === activeIndex;
            return (
              <Link
                key={item.href}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                href={item.href}
                prefetch={false}
                onClick={() => {
                  if (idx !== activeIndex) {
                    setPendingIndex(idx);
                  }
                }}
                aria-current={active ? "page" : undefined}
                className="btn-tactile relative z-10 flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-white/72 active:scale-95"
              >
                <Icon size={19} weight="regular" className="shrink-0" />
                <span className="text-[10px] font-semibold leading-none tracking-tight">
                  {item.label}
                </span>
              </Link>
            );
          })}

          {/* Seamless sliding white active capsule matching desktop navbar */}
          <div
            aria-hidden="true"
            style={{
              clipPath: clipInset,
              opacity: visible ? 1 : 0,
            }}
            className={`nav-pill-clip pointer-events-none absolute inset-0 z-20 grid grid-cols-5 items-center rounded-full bg-white text-[#07070b] shadow-sm ${
              animatePill ? "nav-pill-animate" : ""
            }`}
          >
            {MOBILE_DOCK.map((item) => {
              const Icon = item.icon;
              return (
                <span
                  key={item.href}
                  className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-full"
                >
                  <Icon size={19} weight="fill" className="shrink-0" />
                  <span className="text-[10px] font-bold leading-none tracking-tight">
                    {item.label}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </nav>
  );
}
