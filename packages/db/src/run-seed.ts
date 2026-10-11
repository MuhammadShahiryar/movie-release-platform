import { createDatabase } from "./client.js";
import { seedDatabase } from "./seed.js";

const connection = createDatabase(
  process.env.DATABASE_URL ??
    "postgresql://app:app_password@localhost:5432/movie_platform",
);

try {
  const result = await seedDatabase(connection.db);
  console.log(`Seed complete: ${JSON.stringify(result)}`);
} finally {
  await connection.close();
}
