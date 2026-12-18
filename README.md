# Social Media API

A social media REST API: accounts and auth, friend requests, posts, comments, likes and blocks.

Express 5 + TypeScript, MongoDB with Mongoose, Redis for token revocation, Zod for validation, multer for uploads.

## Requirements

- Node.js 20 or newer
- MongoDB
- Redis
- A Gmail account with an app password, used to send the confirmation emails

## Setup

```bash
git clone https://github.com/hossam-Jz/social-media.git
cd social-media
npm install
mkdir -p config && cp .env.example config/dev.env   # then fill in the values
npm run dev
```

`npm run dev` runs `tsc --watch` next to `node --watch dist/index.js`, so the TypeScript is compiled on every save and the server restarts. For production: `npm run build` then `npm start`. It listens on `http://localhost:PORT` (7000 by default).

`config/dev.env` is git-ignored, never commit it.

## Environment variables

| Variable | What it is |
| --- | --- |
| `PORT` | port the server listens on, default 7000 |
| `MODE` | `DEVELOPMENT` adds the stack trace to error responses |
| `MONGO_URI` | MongoDB connection string |
| `REDIS_URL` | Redis connection string |
| `APPLICATION_NAME` | name used in log output |
| `SALT` | bcrypt salt rounds |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, `EMAIL_PASSWORD` | SMTP account used for the OTP emails |
| `ACCESS_USER_SIGNATURE`, `REFRESH_USER_SIGNATURE` | JWT secrets for normal users |
| `ACCESS_ADMIN_SIGNATURE`, `REFRESH_ADMIN_SIGNATURE` | JWT secrets for admins |
| `ACCESS_TOKEN_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN` | token lifetimes in seconds |
| `ENCRYPTION_SECRET_KEY` | 32-byte key used to encrypt phone numbers |
| `WHITE_LIST` | allowed CORS origins |
| `CLIENT_ID` | Google OAuth client id, only needed for social login |

## Endpoints

### Auth - `/api/auth`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/signup` | userName, email, password, confirmPassword |
| PATCH | `/confirm-email` | email, otp |
| POST | `/login` | email, password, returns `credentials` with access and refresh tokens |
| POST | `/refresh-token` | send the refresh token in the header, returns a new `credentials` pair |
| PATCH | `/forget-Password` | email, sends a reset OTP |
| PATCH | `/reset-Password` | email, password, confirmPassword, otp |
| POST | `/social-login` | idToken from Google |
| POST | `/logout` | optional body `{ refreshToken }` to revoke it too |

### Users - `/api/user`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/profile` | my profile |
| POST | `/friend-Request/:userId` | send a friend request |
| GET | `/friend-Requests?page=1&limit=10` | requests sent to me, paginated |
| PATCH | `/friend-Request/:requestId/accept` | accept |
| DELETE | `/friend-Request/:requestId/reject` | reject |
| DELETE | `/friend/:userId` | remove a friend |
| PATCH | `/block/:userId` | block |
| PATCH | `/unblock/:userId` | unblock |

### Posts - `/api/post`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/upload-file` | content and/or attachments, field name `attachments` |
| GET | `/?page=1&limit=10` | feed, newest first, paginated |
| GET | `/:postId` | one post |
| PATCH | `/:postId/like` | toggle like |
| PATCH | `/:postId/update` | edit my post |
| DELETE | `/:postId/delete` | soft delete my post (sets `freezedAt`) |
| POST | `/:postId/create-comment` | add a comment or a reply (`parentId`) |
| GET | `/:postId/comments?page=1&limit=10` | list comments on a post, paginated |
| PATCH | `/update-comment/:commentId` | edit my comment |
| DELETE | `/delete-comment/:commentId` | delete my comment (and its replies) |

## Response shapes

Login, social login and refresh token all answer with the same object:

```json
{
  "message": "Login successful",
  "credentials": { "accessToken": "...", "refreshToken": "..." }
}
```

The refresh endpoint wraps it one level deeper, like every other success response:

```json
{ "message": "Token refreshed successfully", "data": { "credentials": { "accessToken": "...", "refreshToken": "..." } } }
```

Errors are always `{ "message": "..." }`, plus `stack` and `cause` when `MODE` is `DEVELOPMENT`. Status codes: 400 for a bad body or query, 401 for a missing, expired or revoked token, 403 for a blocked action or a missing role, 404 for a resource that does not exist, 409 for a conflict such as an existing friendship or a duplicate email, 429 when the auth rate limit trips.

## What changed in the last cleanup pass

These are breaking, so a saved Postman request or a client needs updating:

- `POST /api/user/profile` is now `GET /api/user/profile`.
- `POST /api/post/:postId/craete-comment` is now `POST /api/post/:postId/create-comment`.
- The token key in the login, social login and refresh responses is `credentials`, not `credentails`.
- Friend request errors now answer 404 (user or request not found), 409 (already friends, request already exists), 403 (either side blocked the other) and 400 (request to yourself) instead of 401 for all of them.
- Post routes answer 404 for a post id that does not exist, instead of 400.

## Auth header

Protected routes expect the token in the `Authorization` header as `USER <token>` or `ADMIN <token>`. The prefix picks which secret verifies the signature.

## Pagination

Every list endpoint takes `page` (default 1) and `limit` (default 10, max 50) and answers with:

```json
{
  "data": {
    "items": [],
    "pagination": { "currentPage": 1, "totalPages": 3, "totalItems": 24 }
  }
}
```

## Project structure

```
src/index.ts              entry point
src/app.controller.ts     express app: middleware, routers, error handler
src/config/               env loading
src/DB/Models/            mongoose models and the Redis repository
src/Modules/              auth, user and posts (controller + service + validation + dto)
src/Middlewares/          authentication, authorization, validation, rate limiter
src/Utils/                token, hashing, encryption, email, multer, responses, pagination
src/uploads/              uploaded files (git-ignored)
```
