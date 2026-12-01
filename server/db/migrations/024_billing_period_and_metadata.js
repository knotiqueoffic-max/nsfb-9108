/**
 * Migration 024 — Billing Period Tracking & Demo Invoice Metadata
 *
 * Adds optional billing period fields to `tenants` so real payment-provider
 * billing dates and cycles can be stored without inventing renewal dates,
 * and adds plan/cycle/mock markers to `invoices`.
 */
exports.up = async function (knex) {
  const hasBillingCycle = await knex.schema.hasColumn('tenants', 'billing_cycle');
  if (!hasBillingCycle) {
    await knex.schema.alterTable('tenants', (t) => {
      t.string('billing_cycle').nullable();
      t.timestamp('plan_activated_at').nullable();
      t.timestamp('current_period_start').nullable();
      t.timestamp('current_period_end').nullable();
    });
  }

  const hasInvPlan = await knex.schema.hasColumn('invoices', 'plan_id');
  if (!hasInvPlan) {
    await knex.schema.alterTable('invoices', (t) => {
      t.string('plan_id').nullable();
      t.string('billing_cycle').nullable();
      t.boolean('is_mock').notNullable().defaultTo(false);
    });
  }
};

exports.down = async function (knex) {
  if (knex.client.config.client === 'pg') {
    await knex.schema.alterTable('invoices', (t) => {
      t.dropColumn('is_mock');
      t.dropColumn('billing_cycle');
      t.dropColumn('plan_id');
    });
    await knex.schema.alterTable('tenants', (t) => {
      t.dropColumn('current_period_end');
      t.dropColumn('current_period_start');
      t.dropColumn('plan_activated_at');
      t.dropColumn('billing_cycle');
    });
  }
};
