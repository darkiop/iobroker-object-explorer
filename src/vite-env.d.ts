/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;

interface RuntimeConfig {
  ioBrokerHost: string;
}

declare interface Window {
  __CONFIG__: RuntimeConfig;
  /** Diagnostics handle for scripts/freeze-probe.js. */
  __OE_DEBUG__?: {
    queryClient: unknown;
    realtimeStats: Record<string, number>;
    commitStats: Record<string, number>;
  };
}
