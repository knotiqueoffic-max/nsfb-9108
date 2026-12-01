require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const db = require('./database');
const { seedDemoEnvironment, resetDemoTenant } = require('./demoSeed');

async function main() {
  const cmd = (process.argv[2] || 'seed').toLowerCase();

  try {
    if (cmd === 'reset') {
      const res = await resetDemoTenant(db);
      console.log(`Demo reset complete: removed ${res.removedTenants} demo tenant(s) and ${res.removedUsers} demo user(s).`);
    } else if (cmd === 'seed') {
      const res = await seedDemoEnvironment({ writeCredentialsFile: true });
      console.log('Demo seed complete for Thread & Bloom Studio + linked Vendor/Subvendor tenants.');
      console.log('Counts:', JSON.stringify(res.counts));
      console.log('Local-only credentials file written to DEMO_CREDENTIALS.local.md (gitignored).');
    } else {
      console.error(`Unknown command '${cmd}'. Use 'seed' or 'reset'.`);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('[Demo Seed Guard/Error]:', err.message);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}

main();
