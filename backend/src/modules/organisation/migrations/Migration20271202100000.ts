import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Order links: an email per roster person; when each person's link was emailed / reminded. */
export class Migration20271202100000 extends Migration {
  async up(): Promise<void> {
    this.addSql(`alter table if exists "organisation_roster_member" add column if not exists "email" text null;`)
    this.addSql(`alter table if exists "organisation_allowance_pick" add column if not exists "emailed_at" timestamptz null;`)
    this.addSql(`alter table if exists "organisation_allowance_pick" add column if not exists "reminded_at" timestamptz null;`)
  }

  async down(): Promise<void> {
    this.addSql(`alter table if exists "organisation_roster_member" drop column if exists "email";`)
    this.addSql(`alter table if exists "organisation_allowance_pick" drop column if exists "emailed_at", drop column if exists "reminded_at";`)
  }
}
