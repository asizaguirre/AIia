interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_BACK_NODE_URL?: string;
  readonly VITE_ADMIN_AGENT_URL?: string;
  readonly VITE_DEMO_MODE?: string;
  readonly BASE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
