const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const logger = require('../logger');
const prisma = require('../db');

// ===== SECURITY CHECK =====
// Warn jika masih menggunakan default credentials
const defaultUsername = 'admin';
const defaultPassword = 'admin123';
const defaultJwtSecret = 'your-secret-key-change-in-production';

let warnedPlaintextAdminPasswordInProd = false;

if (process.env.NODE_ENV === 'production') {
  if (process.env.ADMIN_USERNAME === defaultUsername || 
      process.env.ADMIN_PASSWORD === defaultPassword ||
      process.env.JWT_SECRET === defaultJwtSecret) {
    console.error('⚠️  CRITICAL SECURITY WARNING ⚠️');
    console.error('Default credentials or JWT secret detected in PRODUCTION!');
    console.error('Please update .env with strong, unique credentials immediately.');
    if (process.env.ADMIN_PASSWORD === defaultPassword) {
      process.exit(1); // Jangan biarkan server berjalan dengan default password di production
    }
  }
}

// Helper: hash password dengan bcrypt
async function hashPassword(password) {
  const saltRounds = 10; // Cost factor untuk bcrypt
  return await bcrypt.hash(password, saltRounds);
}

// Helper: verify password dengan bcrypt
async function verifyPassword(password, hash) {
  return await bcrypt.compare(password, hash);
}

// Helper: generate JWT token dengan expiration yang tepat
function generateToken(payload, expiresIn = process.env.JWT_EXPIRES_IN || '24h') {
  const secret = process.env.JWT_SECRET;
  
  if (!secret) {
    throw new Error('JWT_SECRET not configured in .env');
  }
  
  // Warn jika masih menggunakan default secret di production
  if (process.env.NODE_ENV === 'production' && secret === defaultJwtSecret) {
    console.error('⚠️  WARNING: Using default JWT_SECRET in production!');
  }
  
  return jwt.sign(payload, secret, { 
    expiresIn,
    issuer: 'whatsapp-bot-api',
    audience: 'whatsapp-bot-admin'
  });
}

// Helper: generate refresh token (long-lived untuk token rotation)
function generateRefreshToken(payload) {
  const secret = process.env.JWT_SECRET;
  return jwt.sign(payload, secret, { 
    expiresIn: '7d', // Refresh token valid 7 hari
    issuer: 'whatsapp-bot-api',
    subject: 'refresh'
  });
}

// Middleware: verify JWT token dengan validasi ketat
function verifyToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).send({ 
        error: 'Token required. Format: Authorization: Bearer <token>' 
      });
    }

    const token = authHeader.substring(7);
    const secret = process.env.JWT_SECRET;
    
    if (!secret) {
      logger.error('[Auth] JWT_SECRET not configured');
      return res.status(500).send({ error: 'Internal server error' });
    }

    try {
      const decoded = jwt.verify(token, secret);
      
      req.user = decoded;
      next();
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).send({ 
          error: 'Token expired',
          expiredAt: err.expiredAt
        });
      } else if (err.name === 'JsonWebTokenError') {
        logger.warn({ err: err.message }, '[Auth] JWT verification failed');
        return res.status(401).send({ error: 'Invalid token' });
      }
      throw err;
    }
  } catch (err) {
    logger.error({ err: err.message }, '[Auth Error]');
    res.status(401).send({ error: 'Authentication failed' });
  }
}

// Endpoint: Login (generate token)
// Body: { username, password }
// Response: { ok: true, token, refreshToken, expiresIn }
function createAuthRoute() {
  const express = require('express');
  const router = express.Router();

  router.post('/login', async (req, res) => {
    try {
      const { username, password } = req.body;
      
      // Validasi input
      if (!username || !password) {
        return res.status(400).send({ error: 'Username dan password wajib diisi' });
      }

      // Prefer DB-based login (multi-role) if AdminUser exists.
      let dbUser = null;
      try {
        dbUser = await prisma.adminUser.findUnique({
          where: { username },
          select: { id: true, username: true, displayName: true, role: true, passwordHash: true }
        });
      } catch (err) {
        // If DB is not reachable/migrated yet, fall back to env-based auth.
        logger.warn({ err: err.message }, '[Auth] AdminUser lookup failed; falling back to env auth');
      }

      if (dbUser) {
        const passwordValid = await verifyPassword(password, dbUser.passwordHash);
        if (!passwordValid) {
          logger.warn({ username }, '[Auth] Failed login attempt: invalid password');
          return res.status(401).send({ error: 'Username atau password salah' });
        }

        const identity = {
          adminId: dbUser.id,
          username: dbUser.username,
          displayName: dbUser.displayName,
          role: dbUser.role
        };

        const token = generateToken({ ...identity, type: 'access' });
        const refreshToken = generateRefreshToken({ ...identity, type: 'refresh' });

        logger.info({ username, role: dbUser.role }, '[Auth] Successful login (db)');
        return res.send({
          ok: true,
          token,
          refreshToken,
          expiresIn: process.env.JWT_EXPIRES_IN || '24h'
        });
      }

      // Fallback: Get credentials dari environment (legacy single-admin mode)
      const adminUsername = process.env.ADMIN_USERNAME;
      const adminPassword = process.env.ADMIN_PASSWORD;

      if (!adminUsername || !adminPassword) {
        logger.error('[Auth] ADMIN_USERNAME/ADMIN_PASSWORD not configured');
        return res.status(500).send({ error: 'Server configuration error' });
      }

      if (username !== adminUsername) {
        logger.warn({ username }, '[Auth] Failed login attempt: invalid username');
        return res.status(401).send({ error: 'Username atau password salah' });
      }

      let passwordValid = false;
      const adminPasswordIsBcryptHash = typeof adminPassword === 'string' && adminPassword.startsWith('$2');
      if (adminPasswordIsBcryptHash) {
        passwordValid = await verifyPassword(password, adminPassword);
      } else {
        if (process.env.NODE_ENV === 'production' && !warnedPlaintextAdminPasswordInProd) {
          warnedPlaintextAdminPasswordInProd = true;
          logger.warn('[Auth] ADMIN_PASSWORD is not bcrypt-hashed in production. Strongly recommended to use a bcrypt hash.');
        }
        passwordValid = password === adminPassword;
      }

      if (!passwordValid) {
        logger.warn({ username }, '[Auth] Failed login attempt: invalid password');
        return res.status(401).send({ error: 'Username atau password salah' });
      }

      const identity = {
        adminId: null,
        username,
        displayName: null,
        role: 'admin'
      };

      const token = generateToken({ ...identity, type: 'access' });
      const refreshToken = generateRefreshToken({ ...identity, type: 'refresh' });

      logger.info({ username }, '[Auth] Successful login (env fallback)');
      res.send({
        ok: true,
        token,
        refreshToken,
        expiresIn: process.env.JWT_EXPIRES_IN || '24h'
      });
    } catch (err) {
      logger.error({ err: err.message }, '[Auth Login Error]');
      res.status(500).send({ error: 'Login failed' });
    }
  });

  // Endpoint: Refresh token
  // Header: Authorization: Bearer <refreshToken>
  // Response: { ok: true, token, expiresIn }
  router.post('/refresh', (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).send({ error: 'Refresh token required' });
      }

      const refreshToken = authHeader.substring(7);
      const secret = process.env.JWT_SECRET;

      try {
        const decoded = jwt.verify(refreshToken, secret);

        // Validasi bahwa ini adalah refresh token
        if (decoded.type !== 'refresh') {
          return res.status(401).send({ error: 'Invalid token type' });
        }

        // Generate access token baru
        const newToken = generateToken({
          adminId: decoded.adminId || null,
          username: decoded.username,
          displayName: decoded.displayName || null,
          role: decoded.role,
          type: 'access'
        });

        console.log(`[Auth] Token refreshed for user: ${decoded.username}`);
        res.send({ 
          ok: true, 
          token: newToken,
          expiresIn: process.env.JWT_EXPIRES_IN || '24h'
        });
      } catch (err) {
        logger.warn({ err: err.message }, '[Auth Refresh Error verify]');
        return res.status(401).send({ error: 'Refresh token invalid or expired' });
      }
    } catch (err) {
      logger.error({ err: err.message }, '[Auth Refresh Error]');
      res.status(500).send({ error: 'Refresh failed' });
    }
  });

  return router;
}

module.exports = { 
  generateToken, 
  generateRefreshToken,
  verifyToken, 
  createAuthRoute,
  hashPassword,
  verifyPassword
};
