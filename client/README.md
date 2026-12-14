# Church Inventory — Frontend (v2 interface)

The new design (خدمة وسائل الإيضاح): Arabic by default with an English switch, React 18 + Vite + Tailwind.
It talks to the API in `../server` and keeps every feature of the previous interface.

## What people can do

| | Guest | Servant (خادم) | Coordinator (أمين خدمة) | A/V servants (manager) |
|---|---|---|---|---|
| Browse items and photos, see what is free now or at a chosen time | ✅ | ✅ | ✅ | ✅ |
| Prices | | | ✅ | ✅ |
| Request several items at once for a pick-up and return time (up to 90 days ahead) | → sign in | ✅ | ✅ | ✅ (chooses the ministry) |
| My requests, cancel before it is prepared, comments on a request | | ✅ | ✅ | ✅ |
| Ministry account (their grade group) + Excel download | | | ✅ | |
| Item history and condition history | | | ✅ | ✅ |
| Prepare / return / cancel / any status, condition reports, items, photos, Excel upload, restore deleted items, ministry billing, users and roles | | | | ✅ |
| Edit own profile | | ✅ | ✅ | ✅ |

## Setup

```bash
npm install
cp .env.example .env   # VITE_API_URL = the server's address, e.g. https://your-api.vercel.app (no /api at the end)
npm run dev            # http://localhost:5173 — with VITE_API_URL empty, /api is proxied to http://localhost:5000
npm run build          # production files in dist/
npm run lint
```

On Vercel this folder is its own project (root directory `client`), with `VITE_API_URL` set as an environment variable.
