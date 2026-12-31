# Putting the site online

The site runs as four pieces, each within a free plan at this size:

| Piece                         | Where                                |
| ----------------------------- | ------------------------------------ |
| Website (`apps/web`)          | Vercel project                       |
| API (`apps/api`)              | A second Vercel project              |
| Database                      | Neon Postgres                        |
| Daily refresh and alert email | GitHub Actions (`daily-refresh.yml`) |

Anyone can browse the public site. Following is locked behind the owner's password.

## 1. Database

1. Create a Neon project in AWS US East (N. Virginia), close to Vercel's default region.
2. Neon shows two addresses. The **pooled** one (its host contains `-pooler`) is for the API. The **direct** one is for copying data and for GitHub.
3. Put the direct one in a file named `.env.hosted` in this folder. Git ignores it.

   ```bash
   DATABASE_URL='postgresql://...'
   ```

4. Copy the local database into the new, empty one:

   ```bash
   set -a; . ./.env.hosted; set +a
   docker exec -e DATABASE_URL movie_platform_postgres sh -c \
     'pg_dump -U app --no-owner --no-privileges -Fc movie_platform | pg_restore --no-owner --exit-on-error -d "$DATABASE_URL"'
   ```

## 2. Secrets

- `OWNER_API_TOKEN`: run `openssl rand -hex 32`. The website and API must have the same value.
- `OWNER_PASSWORD`: 16 or more characters, from a password manager. Sign-in attempts are not counted, so do not choose something guessable.
- For Gmail, create an app password for sending. Your normal password will not work.

## 3. Vercel

Import the GitHub repository twice, changing the Root Directory each time. The build settings come from the `vercel.json` files. Add the variables to **Production only**, so preview copies never touch real data.

| Project | Root Directory | Variables                                                                        |
| ------- | -------------- | -------------------------------------------------------------------------------- |
| API     | `apps/api`     | `DATABASE_URL` (pooled), `OWNER_API_TOKEN`, `WEB_ORIGIN` (the website's address) |
| Website | `apps/web`     | `API_ORIGIN` (the API's address), `OWNER_API_TOKEN`, `OWNER_PASSWORD`            |

Create the API first, because the website needs its address. In both projects, the production branch must be the branch you release from.

## 4. Daily refresh

In the GitHub repository settings, create an environment named `production` with:

- Secrets: `DATABASE_URL` (direct), `TMDB_BEARER_TOKEN`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, `ALERT_EMAIL_TO`
- Variables: `WEB_ORIGIN`, `SMTP_HOST` (`smtp.gmail.com`), `SMTP_PORT` (`587`)

Then open Actions, choose **Daily refresh** and run it once by hand. After that it runs every day at 05:17 UTC.

- GitHub only runs schedules from the default branch.
- In a public repository, GitHub stops schedules after 60 days without activity. Turn it back on from the Actions tab.
- When a release changes the database structure, run this job by hand straight away. It applies the change.

## 5. Check it

1. `https://<api>/api/health/ready` answers.
2. `https://<api>/api/follows` says not found.
3. `https://<website>/following` asks for the password.
4. After signing in, follow a title and run the daily job. Its log ends with the number of updates sent.
