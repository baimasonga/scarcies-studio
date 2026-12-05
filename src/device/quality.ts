// How finely the cloth is simulated. Phones and cheap laptops get a coarser cloth
// and fewer solver passes: about 3 times faster for a kaftan (1,284 instead of 2,756
// cloth points, 10 instead of 16 substeps), seams still close to within about 2 mm.
// Printed patterns never depend on this: only the 3D drape does.

import { appStore } from '../storage/store';

export type DrapeQuality = 'full' | 'phone';
export type DrapeQualitySetting = DrapeQuality | 'auto';

export interface DrapeSettings {
  /** cloth mesh spacing in mm */
  spacing: number;
  /** solver substeps per frame */
  substeps: number;
}

export const DRAPE_SETTINGS: Record<DrapeQuality, DrapeSettings> = {
  full: { spacing: 30, substeps: 16 },
  phone: { spacing: 45, substeps: 10 },
};

export const DRAPE_QUALITY_KEY = 'scarcies.drapeQuality';

export interface DeviceHints {
  /** navigator.deviceMemory, GB (Chrome on Android and desktop; missing elsewhere) */
  memoryGb?: number;
  cores?: number;
  /** touch is the main pointer (phones, tablets) */
  coarsePointer?: boolean;
  /** shorter side of the screen, CSS pixels */
  screenShort?: number;
}

/** Phone quality for small touch screens and for devices with little memory or few cores. */
export function autoQuality(h: DeviceHints): DrapeQuality {
  // many laptops have 4 cores and 4 GB, and manage the full drape; only clearly small machines drop
  if (h.memoryGb !== undefined && h.memoryGb <= 2) return 'phone';
  if (h.cores !== undefined && h.cores <= 2) return 'phone';
  if (h.coarsePointer && (h.screenShort ?? Infinity) < 820) return 'phone';
  return 'full';
}

export function deviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : false;
  const short = typeof screen !== 'undefined' ? Math.min(screen.width, screen.height) : undefined;
  return { memoryGb: nav.deviceMemory, cores: nav.hardwareConcurrency || undefined, coarsePointer: coarse, screenShort: short };
}

export function loadQualitySetting(): DrapeQualitySetting {
  try {
    const v = appStore().get(DRAPE_QUALITY_KEY);
    if (v === 'full' || v === 'phone' || v === 'auto') return v;
  } catch {
    /* no storage: automatic */
  }
  return 'auto';
}

export function storeQualitySetting(v: DrapeQualitySetting) {
  try {
    appStore().set(DRAPE_QUALITY_KEY, v);
  } catch {
    /* a screen setting; losing it only means automatic next time */
  }
}

export const resolveQuality = (s: DrapeQualitySetting, h: DeviceHints = deviceHints()): DrapeQuality => (s === 'auto' ? autoQuality(h) : s);
