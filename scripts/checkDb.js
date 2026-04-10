/* eslint-disable no-console */

const fs = require('fs');

const args = new Set(process.argv.slice(2));
const forceProd = args.has('--prod');

function pickEnvPath() {
	if (process.env.DOTENV_CONFIG_PATH) return process.env.DOTENV_CONFIG_PATH;
	const isProd = forceProd || (String(process.env.NODE_ENV || '').toLowerCase() === 'production');
	if (!isProd) return '.env';
	if (fs.existsSync('.env.production.local')) return '.env.production.local';
	return '.env.production';
}

const envPath = pickEnvPath();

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
