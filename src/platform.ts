/** Xiaohongshu mini-tool helpers. Version rules follow the official §3.6 sample. */

export const XHS = typeof __XHS__ !== "undefined" && __XHS__;

export const STORAGE_MIN_CLIENT_VERSION = 9460;
export const SAVE_IMAGE_MIN_CLIENT_VERSION = 9420;
export const SHARE_MIN_CLIENT_VERSION = 9530;
export const VIBRATE_MIN_CLIENT_VERSION = 9500;

export type MiniToolResult = {
  errMsg?: string;
  errCode?: number;
  data?: string | null;
  filePath?: string;
};

export type MiniTool = {
  getLaunchOptions?: () => Promise<unknown>;
  getStorage?: (opts: { key: string }) => Promise<MiniToolResult>;
  setStorage?: (opts: { key: string; data: string }) => Promise<MiniToolResult>;
  share?: (opts: { type: "card" | "image"; image_resource?: string }) => Promise<MiniToolResult>;
  saveImageToPhotosAlbum?: (opts: { filePath: string }) => Promise<MiniToolResult>;
  writeTempFile?: (opts: { data: string }) => Promise<MiniToolResult>;
  vibrateShort?: (opts: { type: "heavy" | "medium" | "light" }) => Promise<MiniToolResult>;
};

type XhsWindow = Window & {
  xhs?: {
    launchOptions?: unknown;
    miniTool?: MiniTool;
  };
};

function xhsWindow(): XhsWindow {
  return window as XhsWindow;
}

export function readBuildVersion(launchOptions: unknown): number | null {
  const miniToolEnv =
    launchOptions && typeof launchOptions === "object"
      ? (launchOptions as { miniToolEnv?: { buildVersion?: unknown } }).miniToolEnv
      : undefined;
  const value = miniToolEnv && miniToolEnv.buildVersion;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
  const version = Number(value);
  return Number.isSafeInteger(version) ? version : null;
}

export async function getBuildVersion(): Promise<number | null> {
  const xhs = xhsWindow().xhs;
  const syncBuildVersion = readBuildVersion(xhs && xhs.launchOptions);
  if (syncBuildVersion !== null) return syncBuildVersion;

  const miniTool = xhs && xhs.miniTool;
  if (!miniTool || typeof miniTool.getLaunchOptions !== "function") return null;

  try {
    const launchOptions = await miniTool.getLaunchOptions();
    return readBuildVersion(launchOptions);
  } catch {
    return null;
  }
}

export function getClientVersion(buildVersion: number | null): number | null {
  return Number.isSafeInteger(buildVersion) && (buildVersion as number) > 0
    ? Math.floor((buildVersion as number) / 1000)
    : null;
}

export function isClientVersionAtLeast(buildVersion: number | null, minimumClientVersion: number): boolean {
  const clientVersion = getClientVersion(buildVersion);
  return clientVersion !== null && clientVersion >= minimumClientVersion;
}

export async function getMiniToolForClient(
  minimumClientVersion: number,
  methodNames: string[],
): Promise<MiniTool | null> {
  const buildVersion = await getBuildVersion();
  if (!isClientVersionAtLeast(buildVersion, minimumClientVersion)) return null;
  const miniTool = xhsWindow().xhs && xhsWindow().xhs!.miniTool;
  if (!miniTool) return null;
  for (const name of methodNames) {
    if (typeof (miniTool as Record<string, unknown>)[name] !== "function") return null;
  }
  return miniTool;
}

export function miniTool(): MiniTool | null {
  const xhs = xhsWindow().xhs;
  return (xhs && xhs.miniTool) || null;
}

export function buzzDevice(ms: number): void {
  if (!XHS) {
    if (navigator.vibrate) navigator.vibrate(ms);
    return;
  }
  void getMiniToolForClient(VIBRATE_MIN_CLIENT_VERSION, ["vibrateShort"]).then((tool) => {
    if (!tool || typeof tool.vibrateShort !== "function") return;
    const type = ms >= 40 ? "heavy" : ms >= 20 ? "medium" : "light";
    void tool.vibrateShort({ type }).catch(() => undefined);
  });
}
