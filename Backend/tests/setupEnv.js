// Lets the unit tests run on a fresh checkout. Values from the shell, CI or .env always win; only
// missing ones are filled in. The database address leads nowhere, so tests that need a database
// fail clearly instead of touching a real one.
require('dotenv').config();

const defaults = {
  DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/smarthaul_unit_tests_have_no_database',
  JWT_SECRET: 'unit-tests-only-jwt-secret-not-for-production',
  AES_SECRET_KEY: '0123456789abcdef'.repeat(4),
};
for (const [name, value] of Object.entries(defaults)) {
  if (!process.env[name]) process.env[name] = value;
}
