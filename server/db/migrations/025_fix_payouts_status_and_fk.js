/**
 * Migration 025 — Fix payouts status constraint ('pending' | 'ordered' | 'received' | 'paid')
 * and stale SQLite "users_old" foreign key reference on payouts.
 */
exports.up = async function (knex) {
  const client = knex.client.config.client;

  if (client === 'sqlite3' || client === 'better-sqlite3') {
    await knex.raw('PRAGMA foreign_keys = OFF');
    try {
      await knex.schema.createTable('payouts_rebuilt', (t) => {
        t.increments('id').primary();
        t.integer('worker_id').unsigned().notNullable().references('id').inTable('users').onDelete('CASCADE');
        t.date('period_start').notNullable();
        t.date('period_end').notNullable();
        t.integer('total_pieces').defaultTo(0);
        t.float('total_hours').defaultTo(0);
        t.integer('total_days').defaultTo(0);
        t.float('total_amount').defaultTo(0);
        t.string('status').notNullable().defaultTo('ordered'); // pending | ordered | received | paid
        t.datetime('paid_at').nullable();
        t.text('notes').nullable();
        t.datetime('created_at').defaultTo(knex.fn.now());
        t.integer('tenant_id').defaultTo(1);
      });

      const cols = [
        'id',
        'worker_id',
        'period_start',
        'period_end',
        'total_pieces',
        'total_hours',
        'total_days',
        'total_amount',
        'status',
        'paid_at',
        'notes',
        'created_at',
        'tenant_id',
      ];
      await knex.raw(
        `INSERT INTO payouts_rebuilt (${cols.join(', ')}) SELECT ${cols.join(', ')} FROM payouts`
      );
      await knex.schema.dropTable('payouts');
      await knex.schema.renameTable('payouts_rebuilt', 'payouts');
    } finally {
      await knex.raw('PRAGMA foreign_keys = ON');
    }
  } else {
    await knex.raw('ALTER TABLE payouts DROP CONSTRAINT IF EXISTS payouts_status_check');
  }
};

exports.down = async function () {
  // Non-destructive down migration to preserve payout status history
};
