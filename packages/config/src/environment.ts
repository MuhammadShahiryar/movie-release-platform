import { z } from "zod";

const commonSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_ENV: z.string().min(1).default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://app:app_password@localhost:5432/movie_platform"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  TMDB_API_KEY: z.string().min(1).optional(),
  TMDB_BEARER_TOKEN: z.string().min(1).optional(),
});

const apiEnvironmentSchema = commonSchema
  .extend({
    PORT: z.coerce.number().int().positive().max(65_535).default(4000),
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    API_ORIGIN: z.url().default("http://localhost:4000"),
    JWT_ACCESS_PRIVATE_KEY_OR_SECRET: z.string().min(32).optional(),
    JWT_ACCESS_PUBLIC_KEY: z.string().optional(),
    JWT_ISSUER: z.string().min(1).default("movie-release-platform"),
    JWT_AUDIENCE: z.string().min(1).default("movie-release-platform-web"),
    ACCESS_TOKEN_TTL: z.string().min(1).default("15m"),
    REFRESH_TOKEN_TTL: z.string().min(1).default("30d"),
  })
  .superRefine((environment, context) => {
    if (
      environment.NODE_ENV === "production" &&
      !environment.JWT_ACCESS_PRIVATE_KEY_OR_SECRET
    ) {
      context.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_PRIVATE_KEY_OR_SECRET"],
        message: "is required in production",
      });
    }
  });

const workerEnvironmentSchema = commonSchema
  .extend({
    WORKER_MODE: z
      .enum(["continuous", "one-shot", "sample", "refresh", "alerts"])
      .default("continuous"),
    TMDB_CONCURRENCY: z.coerce.number().int().positive().max(20).default(4),
    TMDB_SAMPLE_MOVIES: z.coerce.number().int().min(0).max(100).default(25),
    TMDB_SAMPLE_TV: z.coerce.number().int().min(0).max(100).default(25),
    INGEST_TMDB_MEDIA_KIND: z.enum(["movie", "tv"]).optional(),
    INGEST_TMDB_EXTERNAL_ID: z
      .string()
      .regex(/^[1-9]\d*$/)
      .optional(),
    INGESTION_IDEMPOTENCY_KEY: z.string().trim().min(1).max(200).optional(),
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    // The defaults deliver to the local Mailpit inbox, never to a real address.
    SMTP_HOST: z.string().min(1).default("localhost"),
    SMTP_PORT: z.coerce.number().int().positive().max(65_535).default(1025),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_FROM: z.email().default("no-reply@example.com"),
    ALERT_EMAIL_TO: z.email().default("me@example.com"),
  })
  .superRefine((environment, context) => {
    if (
      !["localhost", "127.0.0.1"].includes(environment.SMTP_HOST) &&
      environment.ALERT_EMAIL_TO.endsWith("@example.com")
    ) {
      context.addIssue({
        code: "custom",
        path: ["ALERT_EMAIL_TO"],
        message: "is required when SMTP_HOST is a real mail server",
      });
    }
    if (environment.WORKER_MODE !== "one-shot") return;
    for (const field of [
      "INGEST_TMDB_MEDIA_KIND",
      "INGEST_TMDB_EXTERNAL_ID",
      "INGESTION_IDEMPOTENCY_KEY",
    ] as const) {
      if (!environment[field]) {
        context.addIssue({
          code: "custom",
          path: [field],
          message: "is required in one-shot mode",
        });
      }
    }
  });

export type ApiEnvironment = z.infer<typeof apiEnvironmentSchema>;
export type WorkerEnvironment = z.infer<typeof workerEnvironmentSchema>;

function withProviderAliases(input: Record<string, unknown>) {
  return {
    ...input,
    TMDB_API_KEY: input.TMDB_API_KEY ?? input.API_KEY,
    TMDB_BEARER_TOKEN: input.TMDB_BEARER_TOKEN ?? input.API_Read_Access_Token,
  };
}

function parseEnvironment<T>(
  schema: z.ZodType<T>,
  input: Record<string, unknown>,
): T {
  const result = schema.safeParse(withProviderAliases(input));

  if (!result.success) {
    const fields = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${fields}`);
  }

  return result.data;
}

export function validateApiEnvironment(
  input: Record<string, unknown>,
): ApiEnvironment {
  return parseEnvironment(apiEnvironmentSchema, input);
}

export function validateWorkerEnvironment(
  input: Record<string, unknown>,
): WorkerEnvironment {
  return parseEnvironment(workerEnvironmentSchema, input);
}
