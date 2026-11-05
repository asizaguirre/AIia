# AlEx Grid Frontend — Vercel Deployment Guide

This document explains how to deploy the **AlEx Grid Frontend** as a standalone application on **Vercel**, completely separated from the backend (`back-node`).

---

## 📋 Prerequisites

- **Vercel account** (free tier works)
- **Node.js 18+** installed locally
- **Back-Node API** already deployed and accessible via HTTPS (or use demo mode)
- **Git repository** with the frontend code (this directory)

---

## 🚀 Quick Deploy (Vercel Dashboard)

1. **Push this `frontend/` folder to a Git repository** (GitHub, GitLab, or Bitbucket)
2. **Import the project in Vercel**:
   - Go to [Vercel Dashboard](https://vercel.com/dashboard)
   - Click **"Add New..."** → **"Project"**
   - Select your repository
   - Set **Root Directory** to `frontend` (if repo contains multiple projects)
3. **Configure Build Settings** (auto-detected from `vercel.json`):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Install Command**: `npm install`
4. **Add Environment Variables** (see below)
5. **Deploy!**

---

## ⚙️ Environment Variables

Set these in **Vercel Dashboard → Settings → Environment Variables**:

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| `VITE_BACK_NODE_URL` | ✅ Yes | Your deployed Back-Node API URL (HTTPS). Leave empty for same-origin via rewrites. | `https://api.yourdomain.com` |
| `VITE_WS_ENDPOINT` | No | WebSocket endpoint for real-time orders. Defaults to `VITE_BACK_NODE_URL` with `wss://`. | `wss://api.yourdomain.com` |
| `VITE_GOOGLE_CLIENT_ID` | No | Google OAuth Client ID for authentication. | `123456789-abc.apps.googleusercontent.com` |
| `VITE_DEMO_MODE` | No | Set to `"true"` for demo/preview without real backend. | `"false"` |

> **Note**: In Vercel, prefix variables with `VITE_` so they're embedded in the client bundle at build time.

### Same-Origin Deployment (Frontend + Backend on Same Domain)

If you deploy both frontend and backend under the same domain (e.g., using Vercel rewrites or a reverse proxy):

1. Leave `VITE_BACK_NODE_URL` **empty** (or don't set it)
2. Configure rewrites in `vercel.json` (already included) to proxy `/api/*` and `/ws/*` to your backend
3. The frontend will automatically use relative paths (`/api/...`)

---

## 🔧 Local Development

```bash
# Install dependencies
npm install

# Copy example env and configure
cp .env.example .env.local

# Edit .env.local with your local backend URL
# VITE_BACK_NODE_URL=http://localhost:3001

# Start dev server (with proxy to backend)
npm run dev
```

The Vite dev server proxies `/api` and `/ws` to `BACK_NODE_PROXY_TARGET` (default `http://127.0.0.1:3001`).

---

## 🏗️ Production Build

```bash
# Build for production (outputs to dist/)
npm run build

# Preview production build locally
npm run preview
```

### Build Output

```
dist/
├── index.html          # Entry point
├── manifest.json       # PWA manifest
├── sw.js              # Service Worker (offline support)
├── assets/
│   ├── index-[hash].js
│   ├── index-[hash].css
│   └── ...            # Other hashed assets
```

---

## 📁 Project Structure (Frontend Only)

```
frontend/
├── public/                 # Static assets (served as-is)
│   ├── icon.svg
│   ├── icon-192.png
│   ├── icon-512.png
│   └── manifest.json
├── src/
│   ├── core/               # Core utilities (API, auth, crypto, config)
│   │   ├── api/            # API endpoints
│   │   ├── auth/           # Google Auth service
│   │   ├── config/         # ServerConfigStore (backend URL persistence)
│   │   ├── crypto/         # Encryption, signing, back-conf management
│   │   ├── net/            # ApiClient, WebSocketClient
│   │   ├── offline/        # Offline queue, storage
│   │   ├── secure/         # Secure storage (IndexedDB/WebCrypto)
│   │   └── state/          # Global app state (AppStore)
│   ├── modules/            # Feature modules
│   │   └── delivery/       # DeliveryPlatformManager, types
│   ├── ui/                 # React components, views, hooks
│   ├── assets/             # Images, fonts (imported in code)
│   ├── styles.css          # Global styles (Tailwind)
│   ├── main.tsx            # App entry point
│   └── env.d.ts            # TypeScript env declarations
├── index.html              # HTML template
├── package.json
├── tsconfig.json
├── vite.config.ts          # Vite configuration
├── vercel.json             # Vercel deployment config
├── .env.example            # Environment variables template
└── README-FRONTEND.md      # This file
```

---

## 🔐 Key Architecture Points

### API Root Resolution

The frontend resolves the API base URL via `src/core/net/ApiClient.ts`:

```typescript
// Priority order:
1. VITE_BACK_NODE_URL (build-time env var) — if set, used as absolute URL
2. Empty string → same-origin (/api) — uses relative paths
```

### ServerConfigStore (Runtime Config)

For native apps (Capacitor/Tauri), the backend URL can be configured at runtime via `ServerConfigStore` (saved in localStorage/Capacitor Preferences). On web, it falls back to `VITE_BACK_NODE_URL` or current origin.

### Service Worker (Offline-First)

- Registered automatically in production (`main.tsx`)
- Caches static assets and `index.html` for offline navigation
- **Excludes `/api/*` requests** — always goes to network
- Configured in `vite.config.ts` via custom plugin

### Authentication Flow

1. User clicks "Continue with Google"
2. Frontend fetches `/api/auth/config` to get `googleClientId`
3. Google One Tap / OAuth flow authenticates user
4. Backend returns JWT / session → frontend stores in secure storage
5. Subsequent requests signed with `RequestSigner` (HMAC)

---

## 🌐 Vercel-Specific Configuration

### `vercel.json` Explained

| Section | Purpose |
|---------|---------|
| `buildCommand` / `outputDirectory` | Standard Vite build |
| `headers` | Security headers, caching for assets, SW config |
| `rewrites` | SPA fallback (`/* → /index.html`), API/WebSocket proxy ready |
| `env` | Maps Vercel secrets to build-time `VITE_*` variables |

### Custom Domain

1. In Vercel Dashboard → **Settings → Domains**
2. Add your domain (e.g., `app.yourdomain.com`)
3. Configure DNS as instructed
4. Update `VITE_BACK_NODE_URL` if backend is on different domain

---

## 🐛 Troubleshooting

### "API calls failing in production"

- ✅ Ensure `VITE_BACK_NODE_URL` is set in Vercel **Production** environment
- ✅ Verify backend CORS allows your Vercel domain
- ✅ Check browser console for mixed-content errors (HTTP vs HTTPS)

### "Service Worker not working"

- ✅ Must be served over HTTPS (or localhost)
- ✅ Check `sw.js` is accessible at `/sw.js`
- ✅ Verify `Service-Worker-Allowed: /` header (set in `vercel.json`)

### "Google Auth not working"

- ✅ Add Vercel domain to **Google Cloud Console → Authorized JavaScript origins**
- ✅ Add `/api/auth/callback` (or your callback path) to **Authorized redirect URIs**
- ✅ Ensure `VITE_GOOGLE_CLIENT_ID` is set in Vercel

### "Build fails with TypeScript errors"

```bash
# Run type check locally first
npm run build  # includes tsc
```

### "Environment variables not working"

- ✅ Must be prefixed with `VITE_` for Vite to embed them
- ✅ Redeploy after adding/updating variables in Vercel dashboard
- ✅ Check **Build Logs** in Vercel for `VITE_` variables being injected

---

## 📦 Deploying Backend Separately

This frontend expects a **Back-Node** API with these endpoints:

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/auth/config` | GET | Public config (Google Client ID, node name) |
| `/api/auth/google` | POST | Google credential exchange |
| `/api/auth/register` | POST | Business registration |
| `/api/tenant/delivery/*` | * | Delivery platform management |
| `/api/public/delivery-menu/*` | GET | Public menu/catalog |
| `/ws/orders` | WS | Real-time order updates |

Deploy the backend independently (Railway, Render, Fly.io, AWS, etc.) and point `VITE_BACK_NODE_URL` to it.

---

## 📱 PWA / Mobile Notes

- **iOS Safari**: Add to Home Screen works (manifest + SW configured)
- **Android Chrome**: Full PWA support (install prompt, offline)
- **Capacitor**: For native Android/iOS builds, use `npm run tauri:build` or Capacitor commands
- **Tauri**: For desktop builds, use `npm run tauri:build`

---

## 🔗 Related Documentation

- [Vite Deployment Guide](https://vitejs.dev/guide/static-deploy.html#vercel)
- [Vercel Vite Framework Docs](https://vercel.com/docs/frameworks/vite)
- [Back-Node API Docs](../back-node/README.md) *(if available)*
- [AlEx Grid Architecture](../docs/ALEXGRID.md)

---

## 📄 License

Part of the AlEx Grid Platform. See root `LICENSE` file.