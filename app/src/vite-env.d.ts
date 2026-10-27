/// <reference types="vite/client" />

/** Set by vite.config.ts: the deploy's commit, or the build time. */
declare const __BUILD_ID__: string;

/** Set by vite.config.ts from content/i18n/locales.yaml: compiled languages, source first. */
declare const __LOCALES__: { id: string; dir: "ltr" | "rtl"; visibility: "live" | "beta" | "pseudo" }[];
