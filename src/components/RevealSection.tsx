"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ensureGsapRegistered, gsap, ScrollTrigger } from "@/lib/gsap";

interface RevealSectionProps {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  staggerSelector?: string;
  staggerSec?: number;
  refreshKey?: string | number;
}

export function RevealSection({
  children,
  className = "",
  delayMs = 0,
  staggerSelector,
  staggerSec = 0.045,
  refreshKey,
}: RevealSectionProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    ensureGsapRegistered();

    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const rect = node.getBoundingClientRect();
      // Already scrolled above the viewport (e.g. back navigation): keep immediately visible.
      if (rect.bottom < 0) return;

      const heading = node.querySelector<HTMLElement>("[data-gsap-heading]");
      const matchedItems = staggerSelector
        ? Array.from(node.querySelectorAll<HTMLElement>(staggerSelector))
        : [];
      const targets = matchedItems.length > 0 ? matchedItems : [node];
      const step =
        targets.length > 1
          ? Math.min(staggerSec, 0.36 / (targets.length - 1))
          : 0;
      const baseDelay = delayMs / 1000;

      const animateIn = () => {
        if (heading && matchedItems.length > 0) {
          gsap.to(heading, {
            y: 0,
            opacity: 1,
            duration: 0.48,
            delay: baseDelay,
            ease: "power3.out",
            overwrite: "auto",
            clearProps: "transform,opacity",
          });
        }
        gsap.to(targets, {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.56,
          delay: baseDelay,
          stagger: step,
          ease: "power3.out",
          overwrite: "auto",
          clearProps: "transform,opacity",
        });
      };

      const primeHidden = (yOffset: number) => {
        if (heading && matchedItems.length > 0) {
          gsap.set(heading, { y: 12, opacity: 0 });
        }
        gsap.set(targets, { y: yOffset, opacity: 0, scale: 0.975 });
      };

      const inViewNow = rect.top < window.innerHeight * 0.94;
      if (inViewNow) {
        primeHidden(14);
        animateIn();
        return;
      }

      primeHidden(24);
      const trigger = ScrollTrigger.create({
        trigger: node,
        start: "top 92%",
        once: true,
        onEnter: animateIn,
      });

      return () => {
        trigger.kill();
      };
    });

    return () => {
      mm.revert();
    };
  }, [delayMs, staggerSelector, staggerSec, refreshKey]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
