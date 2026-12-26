const express = require('express');
const request = require('supertest');
const { authLimiter, profileLimiter } = require('../../src/middleware/rateLimiter.middleware');

test('failed profile saves are limited per account and never block sign-in', async () => {
  const app = express();
  const fail = (req, res) => res.status(422).end();
  app.put('/me', (req, res, next) => { req.user = { id: req.headers['x-user'] }; next(); }, profileLimiter, fail);
  app.post('/login', authLimiter, fail);
  const save = (user) => request(app).put('/me').set('x-user', user);

  for (let i = 0; i < 10; i++) expect((await save('a')).status).toBe(422);
  const blocked = await save('a');
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.code).toBe('PROFILE_RATE_LIMIT_EXCEEDED');
  expect((await save('b')).status).toBe(422);
  expect((await request(app).post('/login')).status).toBe(422);
});
