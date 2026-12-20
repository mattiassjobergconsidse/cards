/** This app build's ID (injected by Vite; see vite.config.ts). Sent in every network hello. */
declare const __CARDS_BUILD__: string | undefined;

export const BUILD_ID: string = typeof __CARDS_BUILD__ === "string" ? __CARDS_BUILD__ : "test";
