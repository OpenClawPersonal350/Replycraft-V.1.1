const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');

// POST /api/auth/firebase-login - Firebase authentication (new)
router.post('/firebase-login', authController.firebaseLogin);

// GET /api/auth/me - Get current user (requires authentication)
router.get('/me', require('../middleware/auth.middleware').authenticate, authController.getCurrentUser);

// POST /api/auth/register - Register new user (legacy)
router.post('/register', authController.register);

// POST /api/auth/login - Login user (legacy)
router.post('/login', authController.login);

module.exports = router;
