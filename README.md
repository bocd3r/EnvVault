# EnvVault

[![License: MIT](https://img.shields.io/badge/License-MIT-9273F6.svg)](./LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-App%20Router-111111)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-SQLite-2D3748)](https://www.prisma.io/)

**EnvVault** is a local-first `.env` and secret manager for developers. It helps you organize environment variables per project, keep secrets encrypted at rest, and spot configuration drift before it reaches production.

## Preview

| Dark Mode | Light Mode |
| --- | --- |
| ![EnvVault dark mode preview](./docs/dark.png) | ![EnvVault light mode preview](./docs/light.png) |

## Key Features

- **Multi-project workspace** — Manage multiple projects from a single local dashboard.
- **Import existing projects** — Bring an existing project in by using **Browse folder** (native file explorer) or **Scan folder** (local path) to detect `.env*` files automatically.
- **Environment-aware variables** — Default environments per project: `development`, `staging`, and `production`.
- **Local encryption (AES-256-GCM)** — Secret values are encrypted before being stored in SQLite.
- **`.env` import/export** — Import existing `.env` files and export environment files when you need them.
- **Safe `.env.example` generator** — Export shareable example files with secret values replaced by placeholders.
- **Visual diff (side-by-side)** — Compare environments (e.g. `development` → `production`) and copy missing/different keys to the target.
- **Quick audit signals** — Spot empty values and missing descriptions directly in the variables table.
- **Dark/Light mode** — Developer-first UI with theme toggle and Geist/Geist Mono typography.

## Tech Stack

- **Framework:** Next.js (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS
- **Database/ORM:** Prisma + SQLite
- **Validation:** Zod
- **Icons:** Lucide Icons

## Quick Start

```bash
# 1. Install dependencies
pnpm install

# 2. Create your local env file
cp .env.example .env

# 3. Run database migrations
pnpm prisma migrate dev

# 4. Seed example data
pnpm db:seed

# 5. Start the dev server
pnpm dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Security Notes

- **`ENVVAULT_MASTER_KEY`**: Set this in your `.env` to control the master key used to derive the AES-256-GCM encryption key. For local development, EnvVault falls back to a deterministic dev-only key when the variable is not set (convenient, but not for real secrets/production use).
- **Secrets are masked by default**: Secret variable values are returned masked by the API unless explicitly requested with `reveal=true` (e.g. for reveal/copy/export flows). Values are decrypted on the server only when needed.
- **Local database is ignored by Git**: `prisma/dev.db` (and `prisma/dev.db-journal`) are listed in `.gitignore` and should **not** be committed.
- **Do not commit `.env` files**: Real environment files and local secrets should stay out of version control.

## API Overview

Main endpoints:

### Projects

- `GET /api/projects` — List projects (with environment/variable counts)
- `POST /api/projects` — Create a project (also creates `development`, `staging`, `production`)
- `GET /api/projects/[id]` — Get project details and environments
- `PATCH /api/projects/[id]` — Update a project
- `DELETE /api/projects/[id]` — Delete a project
- `POST /api/projects/scan-local` — Scan a local folder path for `.env*` files (preview only)
- `POST /api/projects/import-local` — Create/import a project from a local folder path

### Variables

- `GET /api/projects/[id]/variables?env=development&reveal=false` — List variables for an environment (secrets masked by default)
- `POST /api/projects/[id]/variables` — Create/upsert a variable (encrypts when `isSecret: true`)
- `PATCH /api/variables/[variableId]` — Update a variable (re-encrypts safely when value/secret mode changes)
- `DELETE /api/variables/[variableId]` — Delete a variable

### Import / Export / Diff

- `POST /api/projects/[id]/import` — Import `.env` content (`{ env, content, overwrite?, markAsSecret? }`)
- `GET /api/projects/[id]/export?env=production` — Export a real `.env` file (decrypted server-side for export)
- `GET /api/projects/[id]/export-example?env=development` — Export a safe `.env.example` (secrets replaced with placeholders)
- `GET /api/projects/[id]/diff?source=development&target=production&reveal=false` — Compare two environments

## Project Structure

```text
src/
  app/                # Next.js App Router pages and API routes
  components/         # UI components (sidebar, tables, modals, diff view)
  lib/                # Prisma client, crypto, validators, env parser, API helpers
prisma/
  schema.prisma       # Data model
  seed.ts             # Local seed data
```

## Scripts

```bash
pnpm dev          # Start development server
pnpm build        # Production build
pnpm start        # Run production server
pnpm exec tsc --noEmit  # Type check
pnpm db:seed      # Seed local database
```

## License

MIT © 2026 [Bcod3r Studio](./LICENSE)
