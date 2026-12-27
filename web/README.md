# Beat Sheet: web app

The Next.js app: the editing desk and the front desk from `../docs/architecture.html`.

```bash
npm ci
npm run dev        # http://localhost:3000
npm run lint
npm run typecheck
npm test
npm run build
```

Settings are listed by name in `.env.example`; values go in Vercel or a local `.env.local` (ignored by git). On Vercel, set the project's Root Directory to `web`.
