export const EASE_OUT = [0.23, 1, 0.32, 1];
export const EASE_DRAWER = [0.32, 0.72, 0, 1];

export const SPRING_SNAPPY = {
  type: "spring",
  stiffness: 440,
  damping: 34,
  mass: 0.8,
};

export const fade = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } },
};

export const fadeUp = {
  hidden: { opacity: 0, transform: "translate3d(0, 8px, 0)" },
  visible: { opacity: 1, transform: "translate3d(0, 0, 0)", transition: { duration: 0.22, ease: EASE_OUT } },
  exit: { opacity: 0, transform: "translate3d(0, 4px, 0)", transition: { duration: 0.15, ease: EASE_OUT } },
};

export const modalPanel = {
  hidden: { opacity: 0, transform: "translate3d(0, 8px, 0) scale(0.96)" },
  visible: { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)", transition: { duration: 0.22, ease: EASE_OUT } },
  exit: { opacity: 0, transform: "translate3d(0, 4px, 0) scale(0.97)", transition: { duration: 0.15, ease: EASE_OUT } },
};

export const toastSlide = {
  hidden: { opacity: 0, transform: "translate3d(24px, 0, 0) scale(0.96)" },
  visible: { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)", transition: { duration: 0.4, ease: EASE_DRAWER } },
  exit: { opacity: 0, transform: "translate3d(24px, 0, 0) scale(0.96)", transition: { duration: 0.2, ease: EASE_OUT } },
};

export const popoverScale = {
  hidden: { opacity: 0, transform: "scale(0.94)" },
  visible: { opacity: 1, transform: "scale(1)", transition: { duration: 0.16, ease: EASE_OUT } },
  exit: { opacity: 0, transform: "scale(0.95)", transition: { duration: 0.12, ease: EASE_OUT } },
};

export const lightboxPanel = {
  hidden: { opacity: 0, transform: "scale(0.94)" },
  visible: { opacity: 1, transform: "scale(1)", transition: { duration: 0.22, ease: EASE_OUT } },
  exit: { opacity: 0, transform: "scale(0.96)", transition: { duration: 0.15, ease: EASE_OUT } },
};

export const reducedFade = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.16, ease: EASE_OUT } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } },
};

export function pickVariants(variants, reduceMotion) {
  return reduceMotion ? reducedFade : variants;
}
