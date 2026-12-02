import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Team store items: a shared name so colours of one design show as one card, and "ask for a name" (e.g. fleeces). */
export class Migration20271203100000 extends Migration {
  async up(): Promise<void> {
    this.addSql(`alter table if exists "team_store_item" add column if not exists "group_label" text null;`)
    this.addSql(`alter table if exists "team_store_item" add column if not exists "ask_name" boolean not null default false;`)
  }

  async down(): Promise<void> {
    this.addSql(`alter table if exists "team_store_item" drop column if exists "group_label", drop column if exists "ask_name";`)
  }
}
