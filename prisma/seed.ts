import { PrismaClient } from "@prisma/client";
import { encrypt } from "../src/lib/crypto";

const prisma = new PrismaClient();

type SeedVar = {
  key: string;
  value: string;
  isSecret?: boolean;
  description?: string;
};

type SeedEnv = {
  name: string;
  variables: SeedVar[];
};

type SeedProject = {
  name: string;
  slug: string;
  description?: string;
  environments: SeedEnv[];
};

function maybeEncrypt(value: string, isSecret: boolean): string {
  return isSecret ? encrypt(value) : value;
}

const projects: SeedProject[] = [
  {
    name: "Web Portal",
    slug: "web-portal",
    description: "Customer-facing web application and admin dashboard.",
    environments: [
      {
        name: "development",
        variables: [
          { key: "APP_ENV", value: "development", isSecret: false, description: "Runtime environment name" },
          { key: "APP_URL", value: "http://localhost:3000", isSecret: false, description: "Public base URL" },
          { key: "DATABASE_URL", value: "postgresql://postgres:postgres@localhost:5432/web_portal_dev", isSecret: true, description: "Primary database connection" },
          { key: "NEXTAUTH_SECRET", value: "dev-nextauth-secret-please-change", isSecret: true, description: "Auth session signing secret" },
          { key: "STRIPE_SECRET_KEY", value: "sk_test_dev_portal_secret_key_placeholder", isSecret: true, description: "Stripe API secret" },
          { key: "SENTRY_DSN", value: "https://examplePublicKey@o0.ingest.sentry.io/123456", isSecret: false, description: "Sentry DSN" },
          { key: "FEATURE_NEW_DASHBOARD", value: "true", isSecret: false, description: "Enable new dashboard experiment (missing in production on purpose)" },
          { key: "ANALYTICS_WRITE_KEY", value: "dev_analytics_write_key_abc123", isSecret: true, description: "Analytics ingestion key (missing in production on purpose)" },
        ],
      },
      {
        name: "staging",
        variables: [
          { key: "APP_ENV", value: "staging", isSecret: false, description: "Runtime environment name" },
          { key: "APP_URL", value: "https://staging.portal.example.com", isSecret: false, description: "Public base URL" },
          { key: "DATABASE_URL", value: "postgresql://portal:staging-pass@db.staging.example.com:5432/web_portal_staging", isSecret: true, description: "Primary database connection" },
          { key: "NEXTAUTH_SECRET", value: "staging-nextauth-secret-very-long", isSecret: true, description: "Auth session signing secret" },
          { key: "STRIPE_SECRET_KEY", value: "sk_test_staging_portal_secret_key_placeholder", isSecret: true, description: "Stripe API secret" },
          { key: "SENTRY_DSN", value: "https://examplePublicKey@o0.ingest.sentry.io/123456", isSecret: false, description: "Sentry DSN" },
          { key: "FEATURE_NEW_DASHBOARD", value: "false", isSecret: false, description: "Enable new dashboard experiment" },
          { key: "ANALYTICS_WRITE_KEY", value: "staging_analytics_write_key_def456", isSecret: true, description: "Analytics ingestion key" },
        ],
      },
      {
        name: "production",
        variables: [
          { key: "APP_ENV", value: "production", isSecret: false, description: "Runtime environment name" },
          { key: "APP_URL", value: "https://portal.example.com", isSecret: false, description: "Public base URL" },
          { key: "DATABASE_URL", value: "postgresql://portal:prod-pass@db.prod.example.com:5432/web_portal_prod", isSecret: true, description: "Primary database connection" },
          { key: "NEXTAUTH_SECRET", value: "prod-nextauth-secret-super-long-random", isSecret: true, description: "Auth session signing secret" },
          { key: "STRIPE_SECRET_KEY", value: "sk_live_prod_portal_secret_key_placeholder", isSecret: true, description: "Stripe API secret" },
          { key: "SENTRY_DSN", value: "https://examplePublicKey@o0.ingest.sentry.io/123456", isSecret: false, description: "Sentry DSN" },
          // Intentionally missing FEATURE_NEW_DASHBOARD and ANALYTICS_WRITE_KEY for diff testing.
        ],
      },
    ],
  },
  {
    name: "Mobile App",
    slug: "mobile-app",
    description: "Backend and config for the mobile application.",
    environments: [
      {
        name: "development",
        variables: [
          { key: "APP_ENV", value: "development", isSecret: false, description: "Runtime environment name" },
          { key: "API_BASE_URL", value: "http://localhost:4000", isSecret: false, description: "Mobile API base URL" },
          { key: "JWT_SECRET", value: "dev-jwt-secret", isSecret: true, description: "JWT signing secret" },
          { key: "PUSH_PROVIDER_KEY", value: "dev-push-provider-key-111", isSecret: true, description: "Push notification provider key" },
          { key: "REDIS_URL", value: "redis://localhost:6379", isSecret: true, description: "Redis connection URL" },
        ],
      },
      {
        name: "staging",
        variables: [
          { key: "APP_ENV", value: "staging", isSecret: false, description: "Runtime environment name" },
          { key: "API_BASE_URL", value: "https://staging-api.example.com", isSecret: false, description: "Mobile API base URL" },
          { key: "JWT_SECRET", value: "staging-jwt-secret-long", isSecret: true, description: "JWT signing secret" },
          { key: "PUSH_PROVIDER_KEY", value: "staging-push-provider-key-222", isSecret: true, description: "Push notification provider key" },
          { key: "REDIS_URL", value: "redis://:staging@redis.staging.example.com:6379", isSecret: true, description: "Redis connection URL" },
        ],
      },
      {
        name: "production",
        variables: [
          { key: "APP_ENV", value: "production", isSecret: false, description: "Runtime environment name" },
          { key: "API_BASE_URL", value: "https://api.example.com", isSecret: false, description: "Mobile API base URL" },
          { key: "JWT_SECRET", value: "prod-jwt-secret-very-long-random", isSecret: true, description: "JWT signing secret" },
          { key: "PUSH_PROVIDER_KEY", value: "prod-push-provider-key-333", isSecret: true, description: "Push notification provider key" },
          { key: "REDIS_URL", value: "redis://:prod@redis.prod.example.com:6379", isSecret: true, description: "Redis connection URL" },
        ],
      },
    ],
  },
];

async function main() {
  // Clean existing data for deterministic seed runs.
  await prisma.variable.deleteMany();
  await prisma.environment.deleteMany();
  await prisma.project.deleteMany();

  for (const project of projects) {
    const createdProject = await prisma.project.create({
      data: {
        name: project.name,
        slug: project.slug,
        description: project.description,
        environments: {
          create: project.environments.map((env) => ({
            name: env.name,
            variables: {
              create: env.variables.map((v) => {
                const isSecret = v.isSecret ?? true;
                return {
                  key: v.key,
                  value: maybeEncrypt(v.value, isSecret),
                  isSecret,
                  description: v.description,
                };
              }),
            },
          })),
        },
      },
      include: {
        environments: {
          include: { variables: true },
        },
      },
    });

    const varCount = createdProject.environments.reduce(
      (acc, e) => acc + e.variables.length,
      0,
    );
    console.log(
      `Seeded project "${createdProject.name}" (${createdProject.environments.length} envs, ${varCount} vars)`,
    );
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error("Seed failed:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
