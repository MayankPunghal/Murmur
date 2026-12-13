// Bridge to the Android app (Capacitor). In a normal browser everything here is a no-op.
import { Capacitor, registerPlugin } from '@capacitor/core';

export const isNative = () => Capacitor.isNativePlatform();
const plugin = isNative() ? registerPlugin('MurmurNative') : null;
const safe = async (fn, fallback) => { try { return await fn(); } catch { return fallback; } };

export const native = {
  keepAliveStart: (o) => plugin && safe(() => plugin.startKeepAlive(o)),
  keepAliveUpdate: (o) => plugin && safe(() => plugin.updateKeepAlive(o)),
  keepAliveStop: () => plugin && safe(() => plugin.stopKeepAlive()),
  batteryUnrestricted: () => (plugin ? safe(async () => (await plugin.batteryStatus()).unrestricted, true) : true),
  requestBatteryExemption: () => plugin && safe(() => plugin.requestBatteryExemption()),
  hasAllFilesAccess: () => (plugin ? safe(async () => (await plugin.hasAllFilesAccess()).granted, false) : false),
  requestAllFilesAccess: () => plugin && plugin.requestAllFilesAccess(),
  setBrightness: (v) => plugin && safe(() => plugin.setBrightness({ value: v })),
  scanBooks: () => plugin.scanBooks(),
  /** Read a file from shared storage into a File object. */
  async readFile(path, name) {
    const r = await fetch(Capacitor.convertFileSrc('file://' + path));
    if (!r.ok) throw new Error('Could not read ' + name);
    return new File([await r.blob()], name);
  },
};
