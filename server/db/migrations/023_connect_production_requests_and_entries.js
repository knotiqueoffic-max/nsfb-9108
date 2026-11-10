/**
 * Migration 023 — Connect Production Requests and Production Entries
 *
 * Adds `production_request_id` to `production_entries` and allows `product_id` to be nullable
 * so that accepted production requests (including custom piece-work without a product catalog SKU)
 * can cleanly flow into the production tracking, history, and payout systems.
 */

exports.up = async function (knex) {
  const isSqlite =
    knex.client.config.client === 'sqlite3' ||
    knex.client.config.client === 'better-sqlite3';

  if (isSqlite) {
    await knex.schema.raw('PRAGMA foreign_keys = OFF');

    // 1. Rename existing table
    await knex.schema.renameTable('production_entries', 'production_entries_old');

    // 2. Recreate with nullable product_id and new production_request_id column
    await knex.schema.createTable('production_entries', (t) => {
      t.increments('id').primary();
      t.integer('tenant_id').unsigned().notNullable().defaultTo(1);
      t.integer('worker_id').unsigned().notNullable().references('id').inTable('users');
      t.integer('product_id').unsigned().nullable().references('id').inTable('products');
      t.integer('production_request_id').unsigned().nullable().references('id').inTable('production_requests');
      t.integer('quantity').notNullable().defaultTo(1);
      t.integer('defect_count').defaultTo(0);
      t.date('production_date').notNullable();
      t.text('notes').nullable();
      t.decimal('labor_cost', 10, 2).defaultTo(0);
      t.decimal('hours_worked', 8, 2).nullable();
      t.string('status').notNullable().defaultTo('ordered');
      t.boolean('is_paid').defaultTo(false);
      t.timestamp('paid_at').nullable();
      t.timestamp('created_at').defaultTo(knex.fn.now());
    });

    // 3. Copy existing entries
    const existing = await knex('production_entries_old').select('*');
    for (const row of existing) {
      await knex('production_entries').insert({
        id:                    row.id,
        tenant_id:             row.tenant_id || 1,
        worker_id:             row.worker_id,
        product_id:            row.product_id || null,
        production_request_id: row.production_request_id || null,
        quantity:              row.quantity,
        defect_count:          row.defect_count || 0,
        production_date:       row.production_date,
        notes:                 row.notes || null,
        labor_cost:            row.labor_cost || 0,
        hours_worked:          row.hours_worked || null,
        status:                row.status || (row.is_paid ? 'paid' : 'ordered'),
        is_paid:               Boolean(row.is_paid),
        paid_at:               row.paid_at || null,
        created_at:            row.created_at || knex.fn.now(),
      });
    }

    // 4. Drop old table
    await knex.schema.dropTable('production_entries_old');
    await knex.schema.raw('PRAGMA foreign_keys = ON');
  } else {
    // Postgres RDBMS
    const hasCol = await knex.schema.hasColumn('production_entries', 'production_request_id');
    if (!hasCol) {
      await knex.schema.alterTable('production_entries', (t) => {
        t.integer('production_request_id').unsigned().nullable().references('id').inTable('production_requests');
      });
    }
    await knex.raw('ALTER TABLE production_entries ALTER COLUMN product_id DROP NOT NULL');
  }
};

exports.down = async function (knex) {
  const isSqlite =
    knex.client.config.client === 'sqlite3' ||
    knex.client.config.client === 'better-sqlite3';

  if (isSqlite) {
    await knex.schema.raw('PRAGMA foreign_keys = OFF');
    await knex.schema.renameTable('production_entries', 'production_entries_mod');

    await knex.schema.createTable('production_entries', (t) => {
      t.increments('id').primary();
      t.integer('tenant_id').unsigned().notNullable().defaultTo(1);
      t.integer('worker_id').unsigned().notNullable().references('id').inTable('users');
      t.integer('product_id').unsigned().notNullable().references('id').inTable('products');
      t.integer('quantity').notNullable().defaultTo(1);
      t.integer('defect_count').defaultTo(0);
      t.date('production_date').notNullable();
      t.text('notes').nullable();
      t.decimal('labor_cost', 10, 2).defaultTo(0);
      t.decimal('hours_worked', 8, 2).nullable();
      t.string('status').notNullable().defaultTo('ordered');
      t.boolean('is_paid').defaultTo(false);
      t.timestamp('paid_at').nullable();
      t.timestamp('created_at').defaultTo(knex.fn.now());
    });

    const rows = await knex('production_entries_mod').whereNotNull('product_id').select('*');
    for (const row of rows) {
      await knex('production_entries').insert({
        id:              row.id,
        tenant_id:       row.tenant_id || 1,
        worker_id:       row.worker_id,
        product_id:      row.product_id,
        quantity:        row.quantity,
        defect_count:    row.defect_count || 0,
        production_date: row.production_date,
        notes:           row.notes || null,
        labor_cost:      row.labor_cost || 0,
        hours_worked:    row.hours_worked || null,
        status:          row.status || 'ordered',
        is_paid:         Boolean(row.is_paid),
        paid_at:         row.paid_at || null,
        created_at:      row.created_at || knex.fn.now(),
      });
    }

    await knex.schema.dropTable('production_entries_mod');
    await knex.schema.raw('PRAGMA foreign_keys = ON');
  } else {
    await knex.schema.alterTable('production_entries', (t) => {
      t.dropColumn('production_request_id');
    });
  }
};
