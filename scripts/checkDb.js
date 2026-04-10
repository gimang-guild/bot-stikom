/* eslint-disable no-console */

const fs = require('fs');
const path = require('path');

const args = new Set(process.argv.slice(2));
const forceProd = args.has('--prod');

const projectRoot = path.resolve(__dirname, '..');

function resolveFromProjectRoot(p) {
	const s = String(p || '').trim();
	if (!s) return s;
	return path.isAbsolute(s) ? s : path.resolve(projectRoot, s);
}

function pickEnvPath() {
	if (process.env.DOTENV_CONFIG_PATH) return resolveFromProjectRoot(process.env.DOTENV_CONFIG_PATH);
	const isProd = forceProd || (String(process.env.NODE_ENV || '').toLowerCase() === 'production');
	if (!isProd) return resolveFromProjectRoot('.env');
	if (fs.existsSync(resolveFromProjectRoot('.env.production.local'))) return resolveFromProjectRoot('.env.production.local');
	return resolveFromProjectRoot('.env.production');
}

const envPath = pickEnvPath();

require('dotenv').config({ path: envPath, quiet: true, override: true });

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
		const { host, database } = safeParseDbUrl(process.env.DATABASE_URL);
		console.error('DB_ERR', {
			envPath,
			target: { host, database },
			message: err?.message || String(err)
		});
		process.exitCode = 1;
	})
	.finally(async () => {
		try {
			await prisma.$disconnect();
		} catch {}
	});
