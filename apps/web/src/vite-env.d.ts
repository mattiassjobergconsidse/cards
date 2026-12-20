/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Comma-separated TURN/STUN URLs, e.g. "turn:turn.example.org:3478". Optional. */
  readonly VITE_TURN_URLS?: string;
  readonly VITE_TURN_USERNAME?: string;
  readonly VITE_TURN_CREDENTIAL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
