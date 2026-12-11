import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Designs saved by signed-out shoppers, sent to them by email (models/guest-design.ts). */
export class Migration20261212130000 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      'create table if not exists "guest_design" (' +
        '"id" text not null, ' +
        '"email" text not null, ' +
        '"key_hash" text not null, ' +
        '"ip_hash" text null, ' +
        '"name" text not null, ' +
        '"thumbnail_url" text null, ' +
        '"base_product_id" text null, ' +
        '"base_variant_id" text null, ' +
        '"customizer_metadata" jsonb not null, ' +
        '"claimed_design_id" text null, ' +
        '"created_at" timestamptz not null default now(), ' +
        '"updated_at" timestamptz not null default now(), ' +
        '"deleted_at" timestamptz null, ' +
        'constraint "guest_design_pkey" primary key ("id")' +
        ');'
    )
    this.addSql(
      'create index if not exists "IDX_guest_design_email" on "guest_design" ("email") where "deleted_at" is null;'
    )
    this.addSql(
      'create index if not exists "IDX_guest_design_ip_hash" on "guest_design" ("ip_hash") where "deleted_at" is null;'
    )
  }

  async down(): Promise<void> {
    this.addSql('drop table if exists "guest_design" cascade;')
  }
}
