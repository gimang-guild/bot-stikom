module.exports = {
	apps: [
		{
			name: 'system-wa',
			script: 'src/index.js',
			cwd: __dirname,
			instances: 1,
			autorestart: true,
			max_restarts: 10,
			time: true,
			env_production: {
				NODE_ENV: 'production',
				DOTENV_CONFIG_PATH: '.env.production',
				PORT: '4000'
			}
		}
	]
};
