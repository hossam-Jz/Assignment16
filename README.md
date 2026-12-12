# Assignment16

A social media REST API: accounts and auth, friend requests, posts, comments, likes and blocks.

Express 5 + TypeScript, MongoDB with Mongoose, Redis for token revocation, Zod for validation, multer for uploads.

## Requirements

- Node.js 20 or newer
- MongoDB
- Redis
- A Gmail account with an app password, used to send the confirmation emails

## Setup

```bash
git clone https://github.com/hossam-Jz/Assignment16.git
cd Assignment16
npm install
mkdir -p config && $EDITOR config/dev.env   # fill in the variables below
npm start
```

`npm start` runs `tsc --watch` next to `node --watch dist/index.js`, so the TypeScript is compiled on every save and the server restarts. It listens on `http://localhost:PORT` (7000 by default).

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
| POST | `/login` | email, password, returns access and refresh tokens |
| POST | `/refresh-token` | send the refresh token in the header, returns a new pair |
| PATCH | `/forget-Password` | email, sends a reset OTP |
| PATCH | `/reset-Password` | email, password, confirmPassword, otp |
| POST | `/social-login` | idToken from Google |
| POST | `/logout` | optional body `{ refreshToken }` to revoke it too |

### Users - `/api/user`

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/profile` | my profile |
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
| POST | `/:postId/craete-comment` | add a comment or a reply (`parentId`) |
| PATCH | `/update-comment/:commentId` | edit my comment |
| DELETE | `/delete-comment/:commentId` | delete my comment (and its replies) |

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
