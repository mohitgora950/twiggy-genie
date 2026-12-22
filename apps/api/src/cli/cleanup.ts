import { parseArgs } from 'node:util';
import { loadConfig } from '../config.js';
import { connect } from '../db/client.js';
import { deleteTestUsers, findTestUsers } from '../services/cleanup.js';

const HELP = `Lists, and with --yes deletes, the users made by test tokens and guest chats.
Their carts, orders and tokens go with them. Users with a password, like the demo user, stay.

  pnpm cleanup --before 2026-12-23T20:00+05:30          only lists them
  pnpm cleanup --before 2026-12-23T20:00+05:30 --yes    deletes them

--before is required, so users made after the last eval run, for example by judges, stay.`;

const { values: args } = parseArgs({
  options: {
    before: { type: 'string' },
    yes: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (args.help || !args.before) {
  console.log(HELP);
  process.exit(args.help ? 0 : 1);
}
const before = new Date(args.before);
if (Number.isNaN(before.getTime())) {
  console.error(`--before ${args.before} is not a time. Example: 2026-12-23T20:00+05:30`);
  process.exit(1);
}

const { db, close } = connect(loadConfig().DATABASE_URL, { timeoutMs: 60_000 });
try {
  const found = await findTestUsers(db, before);
  for (const user of found) {
    console.log(`${user.createdAt.toISOString()}  ${user.id}  ${user.orders} orders`);
  }
  const orderCount = found.reduce((sum, user) => sum + user.orders, 0);
  console.log(
    `${found.length} test users made before ${before.toISOString()}, with ${orderCount} orders.`,
  );
  if (!args.yes) {
    console.log('Nothing was deleted. Add --yes to delete them.');
  } else {
    const deleted = await deleteTestUsers(
      db,
      found.map(({ id }) => id),
    );
    console.log(`Deleted ${deleted} test users and everything that belonged to them.`);
  }
} finally {
  await close();
}
