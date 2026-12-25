import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

// Yalnızca yerel geliştirme için varsayılan. Üretimde DATABASE_URL zorunlu olmalı.
export const DEV_DATABASE_URL = 'postgres://hr:hr_dev_password@localhost:5433/hr_system';

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? DEV_DATABASE_URL;
}

export type Database = PostgresJsDatabase<typeof schema>;

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly db: Database;
  private readonly client: postgres.Sql;

  constructor() {
    this.client = postgres(databaseUrl(), { max: 10 });
    this.db = drizzle(this.client, { schema });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.end();
  }
}
