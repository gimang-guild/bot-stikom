const fs = require('fs');
const path = require('path');

const prodEnvLocal = path.join(__dirname, '.env.production.local');
const prodEnvPath = fs.existsSync(prodEnvLocal) ? '.env.production.local' : '.env.production';

module.exports = {
	apps: [
		{
			name: 'bot-stikom',
			script: 'src/index.js',
			cwd: __dirname,
			instances: 1,
			autorestart: true,
			max_restarts: 10,
			time: true,
			env_production: {
				NODE_ENV: 'production',
				DOTENV_CONFIG_PATH: prodEnvPath,
				PORT: '4000'
			}
		}
	]
};
