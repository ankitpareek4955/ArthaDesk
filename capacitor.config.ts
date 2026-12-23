import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.arthadesk.app",
  appName: "ArthaDesk",
  webDir: "dist",
  backgroundColor: "#030508",
  android: {
    backgroundColor: "#030508",
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: "css",
      initialViewportFitValueHint: "cover",
      style: "DARK",
      hidden: false,
    },
    SplashScreen: {
      launchAutoHide: false,
      launchFadeOutDuration: 250,
      backgroundColor: "#0B1117",
      showSpinner: false,
    },
  },
};

export default config;
