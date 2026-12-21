import { Capacitor } from '@capacitor/core';

// Erkennt, ob die App als Website, Android-App oder Windows-App läuft.
function detectPlatform() {
  if (window.desktop?.isDesktop) {
    return window.desktop.platform === 'win32'
      ? { id: 'windows', label: 'Windows-App' }
      : { id: 'desktop', label: 'Desktop-App' };
  }
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'android'
      ? { id: 'android', label: 'Android-App' }
      : { id: Capacitor.getPlatform(), label: 'Mobile App' };
  }
  return { id: 'web', label: 'Website' };
}

export const platform = detectPlatform();
export const isNativeApp = Capacitor.isNativePlatform();
