interface ImportMetaEnv {
  readonly VITE_BACK_NODE_URL?: string;
  readonly BASE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
