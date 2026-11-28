import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export { gsap, ScrollTrigger, useGSAP };

/**
 * Attach a clamped magnetic pointer pull using quickTo.
 * Skips animation automatically when prefers-reduced-motion is active.
 */
export function attachMagnetic(el, strength = 0.22) {
  if (!el) return () => {};
  const mm = gsap.matchMedia();
  let cleanupPointer = () => {};

  mm.add("(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)", () => {
    const xTo = gsap.quickTo(el, "x", { duration: 0.35, ease: "power3.out" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.35, ease: "power3.out" });

    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      const dx = (e.clientX - rect.left - rect.width / 2) * strength;
      const dy = (e.clientY - rect.top - rect.height / 2) * strength;
      xTo(Math.max(-12, Math.min(12, dx)));
      yTo(Math.max(-9, Math.min(9, dy)));
    };

    const onLeave = () => {
      xTo(0);
      yTo(0);
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);

    cleanupPointer = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      gsap.set(el, { x: 0, y: 0 });
    };

    return cleanupPointer;
  });

  return () => {
    cleanupPointer();
    mm.revert();
  };
}
