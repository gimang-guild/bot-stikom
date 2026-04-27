const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const envPath = path.resolve(__dirname, '.env.production.local');
console.log('Using env file:', envPath);
const env = dotenv.parse(fs.readFileSync(envPath, 'utf-8'));
console.log('Parsed ADMIN_USERS_JSON length:', env.ADMIN_USERS_JSON ? env.ADMIN_USERS_JSON.length : 0);
console.log('Parsed ADMIN_USERS:', env.ADMIN_USERS);
console.log('AUTH_FORCE_ENV_USERS:', env.AUTH_FORCE_ENV_USERS);
console.log('AUTH_PREFER_ENV_USERS:', env.AUTH_PREFER_ENV_USERS);

function safeJsonParse(raw) {
  try {
    if (!raw) return null;
    const unwrapOnce = (input) => {
      let s = String(input).trim();
      if (!s) return s;
      if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
        s = s.slice(1, -1).trim();
      }
      return s;
    };
    const first = JSON.parse(unwrapOnce(raw));
    if (typeof first === 'string') {
      return JSON.parse(unwrapOnce(first));
    }
    return first;
  } catch (err) {
    console.error('safeJsonParse failed', err.message);
    return null;
  }
}

const parsedJson = safeJsonParse(env.ADMIN_USERS_JSON);
console.log('parsedJson type:', Array.isArray(parsedJson) ? 'array' : typeof parsedJson);
console.log('parsedJson length:', parsedJson && parsedJson.length);
console.log('parsedJson first:', parsedJson && parsedJson[0]);
