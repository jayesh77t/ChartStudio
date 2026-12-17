# Chart Studio

Chart Studio turns an uploaded CSV or Excel workbook into an editable dashboard. The application starts with an empty workspace and uses the uploaded file’s real columns and values to generate KPI cards and charts.

## Run locally

1. Install Node.js 20 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and add the services you want to enable. Keep credentials in `.env.local`; the example file is safe to commit.
4. Run `npm run dev` and open <http://localhost:3000>.

Upload a CSV, XLSX or XLS file on the first screen, review the parsed rows, then select **Build dashboard**. Imported data and changes are saved in this browser until you sign in and save the project to your account.

## Cloud services

- **MongoDB Atlas:** Set `MONGODB_URI` and `MONGODB_DB_NAME`.
- **Better Auth:** Set a 32 character `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.
- **Email OTP:** Set `RESEND_API_KEY` and a verified `EMAIL_FROM` sender.
- **Google login:** Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Add `http://localhost:3000/api/auth/callback/google` to the OAuth redirect URIs.
- **Groq Cloud:** Set `GROQ_API_KEY` and a model ID available to your account in `GROQ_MODEL`. `GROQ_BASE_URL` may be the API host (`https://api.groq.com`) or include the SDK path; Chart Studio normalizes it to prevent a duplicated `/openai/v1` path.

Imports accept files up to 200 MB and 100,000 rows. Cloud project datasets are stored in MongoDB chunks and support up to 100 MB per dataset.

Restart the development server after changing `.env.local`. Secrets are read only by server code. The AI endpoint accepts a dataset summary and a small sample only after the user opts in to share it.

## Commands

- `npm run dev` — local development
- `npm run typecheck` — TypeScript check
- `npm test` — unit tests
- `npm run build` — production build
