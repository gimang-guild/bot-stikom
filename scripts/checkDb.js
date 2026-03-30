/* eslint-disable no-console */

require('dotenv').config({ path: '.env.production' });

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
	const { host, database } = safeParseDbUrl(process.env.DATABASE_URL);

	const rows = await prisma.$queryRawUnsafe(
		"SELECT now() as now, current_database() as db, inet_server_addr() as server_addr, inet_server_port() as server_port"
	);

	console.log('DB_OK', { target: { host, database }, rows });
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
