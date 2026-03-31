/* eslint-disable no-console */

const args = new Set(process.argv.slice(2));
const forceProd = args.has('--prod');

const envPath =
	process.env.DOTENV_CONFIG_PATH ||
	(forceProd ? '.env.production' : ((String(process.env.NODE_ENV || '').toLowerCase() === 'production') ? '.env.production' : '.env'));

require('dotenv').config({ path: envPath, quiet: true });

const prisma = require('../src/db');

function safeParseDbUrl(databaseUrl) {
	if (!databaseUrl) return { host: null, database: null };
	try {
		const parsed = new URL(databaseUrl);
		const database = (parsed.pathname || '').replace(/^\//, '') || null;
		return { host: parsed.host || null, database };
	} catch {
		return { host: null, database: null };
	}
}

async function main() {
	if (!process.env.DATABASE_URL || !/^postgres(ql)?:\/\//i.test(String(process.env.DATABASE_URL))) {
		throw new Error(`DATABASE_URL is missing or invalid in ${envPath}`);
	}

	const { host, database } = safeParseDbUrl(process.env.DATABASE_URL);

	const rows = await prisma.$queryRawUnsafe(
		"SELECT now() as now, current_database() as db, inet_server_addr() as server_addr, inet_server_port() as server_port"
	);

	console.log('DB_OK', { envPath, target: { host, database }, rows });
}

main()
	.catch((err) => {
		console.error('DB_ERR', err?.message || err);
		process.exitCode = 1;
	})
	.finally(async () => {
		try {
			await prisma.$disconnect();
		} catch {}
	});
