import postgres from "postgres";
declare global {
  // eslint-disable-next-line no-var
  var __bodeliSql: ReturnType<typeof postgres> | undefined;
}
export function db() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");
  globalThis.__bodeliSql ??= postgres(connectionString, {
    ssl: { rejectUnauthorized: true }, max: 4, idle_timeout: 20, connect_timeout: 10,
    prepare: false, connection: { application_name: "bodeli-rdss-portal" },
  });
  return globalThis.__bodeliSql;
}
