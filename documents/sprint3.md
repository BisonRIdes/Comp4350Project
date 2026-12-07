# Sprint 3
 
**Quick links**
 
| What | Where |
| --- | --- |
| Issues / sprint board | [GitHub Issues](https://github.com/BisonRIdes/Comp4350Project/issues) |
| CI/CD workflow | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) |
| Recent CI run | [GitHub Actions run #47736896744](https://github.com/BisonRIdes/Comp4350Project/actions/runs/47736896744) |
| Code quality and coverage | [SonarCloud](https://sonarcloud.io/project/overview?id=BisonRIdes_Comp4350Project) |
| Regression testing notes | [`documents/tests.md`](tests.md) |
| Load test script and report | [Load testing section below](#load-testing) |
| Profiling investigation | [`documents/profiling.md`](profiling.md) |
| Security analysis | [SonarCloud Screenshot](SonarCloudRun.png) & [Trivy Run](https://github.com/BisonRIdes/Comp4350Project/actions/runs/47732487917/job/146344847945#step:3:204) |
| DockerHub image(s) | [`bisonrides-api`](https://hub.docker.com/r/popple2/bisonrides-api) |
| API spec | [`documents/openapi.yaml`](openapi.yaml) |
| Live API docs | https://bisonrides-api.onrender.com/docs |
| Live app | [app.bisonrides.me](https://app.bisonrides.me) |
| Architecture | [Architecture section below](#architecture) |
| Backend setup | [`backend/README.md`](../backend/README.md) |
| Frontend setup | [`Frontend/README.md`](../Frontend/README.md) |
 
## Final Project Summary
 
Sprint 3 added many of the features and quality of life improvements that were missing from the site. We added a review system that allows users to rate other users they have had interactions with. We have merged the Find Ride and Map page into a single page where you can do both of these, and now show route previews and handle detours for the riders getting picked up by drivers. Drivers can now hook up their card with Stripe to receive payments from their riders. Profiles can now be edited, and invalid links direct you either to the homepage or the dashboard depending on if you are logged in. Frontend testing has also been added and integrated into the CI/CD pipeline. Our deployment of the backend has been moved to Docker and DockerHub as well.
 
**Added or changed since Sprint 2**
 
- **Ratings.** Drivers and riders can rate each other from the moment a request is accepted, and can change a rating later. Backend: [PR #128](https://github.com/BisonRIdes/Comp4350Project/pull/128) ([issue #122](https://github.com/BisonRIdes/Comp4350Project/issues/122)). Screens: [PR #143](https://github.com/BisonRIdes/Comp4350Project/pull/143) ([issue #138](https://github.com/BisonRIdes/Comp4350Project/issues/138)).
- **Find a Ride and Map merged into one page** ([PR #130](https://github.com/BisonRIdes/Comp4350Project/pull/130)), with a colour-coded route between two points and a preview of a requested ride ([PR #132](https://github.com/BisonRIdes/Comp4350Project/pull/132)).
- **Edit profile.** Users can change their username, turn "I drive" on or off, and change their password (`PATCH /users/me`) ([PR #133](https://github.com/BisonRIdes/Comp4350Project/pull/133), [issue #104](https://github.com/BisonRIdes/Comp4350Project/issues/104)).
- **Driver payouts with Stripe Connect.** Drivers set up payouts on a new Payouts page (Stripe Express onboarding). Seat payments go to the driver's Stripe account, refunds take the money back from it, and riders can only pay once the driver's payouts are active ([PR #134](https://github.com/BisonRIdes/Comp4350Project/pull/134)).
- **Drivers can cancel rides that have riders.** Paid riders are refunded and everyone who asked to join is emailed. Accepted riders are also emailed when the time or starting point changes. Drivers can't cancel less than 12 hours before departure ([PR #126](https://github.com/BisonRIdes/Comp4350Project/pull/126)).
- **Unknown URLs show a "Page not found" page** instead of a blank screen. It links to the dashboard when signed in and to the home page otherwise ([PR #147](https://github.com/BisonRIdes/Comp4350Project/pull/147), [issue #96](https://github.com/BisonRIdes/Comp4350Project/issues/96)).
- **Chat fixes.** Chats show the ride name ([PR #140](https://github.com/BisonRIdes/Comp4350Project/pull/140), [issue #106](https://github.com/BisonRIdes/Comp4350Project/issues/106)). The message page polls every 1 second instead of 15 ([PR #125](https://github.com/BisonRIdes/Comp4350Project/pull/125), [issue #118](https://github.com/BisonRIdes/Comp4350Project/issues/118)). Access to chats after their rides have expired is restricted to only two days before they are marked as expired and removed ([PR #156](https://github.com/BisonRIdes/Comp4350Project/pull/156), [issue #115](https://github.com/BisonRIdes/Comp4350Project/issues/115)). Further, chats have been updated to load faster, ([PR #157](https://github.com/BisonRIdes/Comp4350Project/pull/157)), [issue #139](https://github.com/BisonRIdes/Comp4350Project/issues/139).
- **Login rate limiting.** After 5 failed logins for one email within 15 minutes, `POST /auth/login` returns `429` ([PR #123](https://github.com/BisonRIdes/Comp4350Project/pull/123), [issue #102](https://github.com/BisonRIdes/Comp4350Project/issues/102)).
- **Frontend tests, run in CI**, using Vitest, React Testing Library and jsdom ([PR #146](https://github.com/BisonRIdes/Comp4350Project/pull/146), [issue #145](https://github.com/BisonRIdes/Comp4350Project/issues/145)). Map component and routing tests are in [PR #150](https://github.com/BisonRIdes/Comp4350Project/pull/150). [PR #154](https://github.com/BisonRIdes/Comp4350Project/pull/154) ([issue #153](https://github.com/BisonRIdes/Comp4350Project/issues/153)) fixed the frontend build and 31 tests that broke when ratings and the tests were merged together.
- **Missing backend regression tags added** so every backend test is part of the regression suite ([PR #155](https://github.com/BisonRIdes/Comp4350Project/pull/155), [issue #151](https://github.com/BisonRIdes/Comp4350Project/issues/151)).
- **Backend image published to Docker Hub and deployed from it.** A new `publish-image` CI job pushes the backend image to Docker Hub (`popple2/bisonrides-api`), tagged with the commit SHA plus `dev` or `latest`, and Render deploys that image ([PR #135](https://github.com/BisonRIdes/Comp4350Project/pull/135)).
- **Profiling investigation** of account creation, with write-up ([PR #137](https://github.com/BisonRIdes/Comp4350Project/pull/137)).
 
The sprint board and closed issues remain the detailed record of completed work.
 
## Testing Status
 
### Unit testing
 
**Backend (unchanged since Sprint 2).** Unit tests use `pytest` with `pytest-asyncio` and live in [`backend/tests/`](../backend/tests/). They cover the Pydantic schemas, the SQLAlchemy models, the login token helpers and the email and Stripe wrappers directly. Outside services are replaced with fakes and mocks (Python's `unittest.mock`, pytest's `monkeypatch`, and a `FakeStripe`), so tests never send real emails or move money. Some tests mock the database session to force failures that are hard to trigger with real requests, such as two people signing up with the same email at once.
 
**Frontend (new in Sprint 3).** The frontend now has an automated test suite using Vitest, React Testing Library and jsdom ([PR #146](https://github.com/BisonRIdes/Comp4350Project/pull/146), [issue #145](https://github.com/BisonRIdes/Comp4350Project/issues/145)). It covers:
 
- **Library code:** the API client, auth, rides, ride requests, chats, places, geocoding, location, ride colours, seen decisions and formatting.
- **Hooks:** for example `useRides`, `useRide`, `useMyRequests`, `useRespondToRequest`, `usePickups` and `useUpdates`.
- **Components:** navbars, route guards, the auth layout, form fields, ride and request cards, the address input and others.
- **Pages:** signup, login, verify, profile, post ride, edit ride, dashboard and others.
 
Map code is covered separately ([PR #150](https://github.com/BisonRIdes/Comp4350Project/pull/150)): the map components, the routing hook and the routing and map helpers. Because jsdom can't draw a real map, `react-leaflet` is replaced with a stand-in that records what the app asks Leaflet to draw. Ratings screens were added with their own components ([PR #143](https://github.com/BisonRIdes/Comp4350Project/pull/143)). The frontend tests live in [`Frontend/src/test`](../Frontend/src/test).
 
### Integration testing
 
**Backend.** Most backend tests call each endpoint through the full app with FastAPI's `TestClient`: routing, validation, the API key and login token, and the ORM. They run against a real throwaway Postgres container started with `testcontainers`, the same database engine we deploy on ([PR #79](https://github.com/BisonRIdes/Comp4350Project/pull/79)). Each test gets a fresh database.
 
**Frontend and backend together.** The frontend and backend are not tested together, and in the future we would add a full suite of end-to-end tests if time allowed.
 
### Regression testing
We still run all tests on every PR, as they only take a few minutes to run and verify that all the functionality that we have added tests for is being tested.
 
### Coverage evidence
 
- **Report:** A recent backend test run can be found [here](https://github.com/BisonRIdes/Comp4350Project/actions/runs/47732487917/job/146344847941#step:8:36), and here is a screenshot of a recent frontend coverage report: ![FrontendCoverageReport](FrontendCoverageReport.png)
- **Overall coverage:** Overall backend coverage is 98%. We have continued to write feature PRs with tests included, so we have maintained high coverage as time has gone on. Overall coverage in the frontend is 97%, which is a huge improvement, especially considering that we started this sprint at 0%. 
 
### Sprint 2 gaps: what happened
 
| Gap from Sprint 2 | Outcome (Addressed / Deferred / Changed) | Explanation |
| --- | --- | --- |
| The frontend has no automated tests | Addressed | Sprint 2 planned to add frontend tests before the final, and we did. The frontend now has a Vitest, React Testing Library and jsdom suite covering library code, hooks, components and pages ([PR #146](https://github.com/BisonRIdes/Comp4350Project/pull/146)), plus the map components and routing helpers ([PR #150](https://github.com/BisonRIdes/Comp4350Project/pull/150)). It runs in CI. |
| Nothing tests the frontend and backend together | Deferred | We did not add end-to-end or contract tests. Frontend tests run without the real backend, so a change to what the API expects could still pass CI on both sides. We would add end-to-end tests if we had more time. |
 
### Remaining testing gaps
 
| Gap | Why it exists | Risk |
| --- | --- | --- |
| No end-to-end or contract tests between the frontend and backend | Time went into building features and into the frontend tests. | A change to an API request or response can break a page without failing CI. This is the main risk from Sprint 2 and is still open. |
| Real map rendering is not tested | jsdom can't draw a real map, so tests replace `react-leaflet` with a stand-in that records what the app asks it to draw ([PR #150](https://github.com/BisonRIdes/Comp4350Project/pull/150)). | Tests check what the app asks Leaflet to draw, not what appears on screen. A Leaflet or tile problem in a real browser would not be caught. |
| Real Stripe is never called in tests | Tests must not depend on Stripe being up or move money. | A change in Stripe's real behaviour won't show up in CI. This includes the new driver payout flow ([PR #134](https://github.com/BisonRIdes/Comp4350Project/pull/134)). |
 
## Load Testing
 
For our load testing, we used JMeter to test against our system.

Here are the files associated with the load test:
- [`sprint3loadtest.jmx`](JMeterFiles/sprint3loadtest.jmx): JMeter test plan
- [`test-users.csv`](JMeterFiles/test-users.csv): user data used in load test
- [`test-rides.csv`](JMeterFiles/test-rides.csv): ride data used in load test

### Notes About Setup
If you wish to set up and run the load test yourself, first open `sprint3loadtest.jmx` in JMeter. After that, make sure that `filename` is the filepath to `test-users.csv` on the `CSV Test User Data` component, and that `filename` is the filepath to `test-rides.csv` on the `CSV Test Ride Data` component.
 
**Workload / scenario**
 
The workflow we tested simulates what the load on our app might be like on particularly busy days when there are lots of people looking for rides, like the first day of class for example. Users first login, after which they're brought to the find rides page, browse a couple of rides. Finally, they pick a ride and create a ride request for it which represents the user finding a ride that works for them.

We split this workflow into these modules in JMeter for the threads to call:
- `User Login`: user logs into the app
- `View All Rides`: user arrives on dashboard and sees all available rides
- `View Ride` x2: user looks at a few rides
- `Request Ride`: user creates a ride request

The user does also delete their ride request at the end, but this is not intended to be  part of the workflow. The purpose of this is to ensure that the user threads can repeat the workflow as many times as needed since one user can only have one ride request per ride, so deleting it ensures the next iteration doesn't get an error.
 
**Results**
 
For our baseline, we used 20 user threads. After running our test plan, we get an overall average request rate of 5.7 req/sec, or 342 req/min. (If you factor out the requests from `Cancel Ride`, we get 4.6 req/sec = 276 req/min) The total error rate was 0% which is a good sign that our application can handle this baseline. 

Something notable about the results are that the average times for each type of request tended to gradually increase as time went on. For example, early login requests were a lot closer to the minimum, 613ms, than they were later on, which is why the average increased to 1696ms. This could indicate that our system could struggle with a more sustained load rather than a spike of a couple of minutes.

![](JMeterFiles/screenshot-baseline.png)
 
**Bottleneck / limitation / notable observation**
 
In a subsequent test where the delay between requests made by user threads is reduced (2000ms to 1000ms for `View All Rides` and both `View Rides`), the error rate was slightly above 0%.

![](JMeterFiles/screenshot-limitation.png)

These errors started appearing when the overall req/sec approached 6 req/sec. We can also see that there are some `Request Ride` requests that exceeded 5000ms. Considering these metrics, it's possible that the errors occured due to a limitation in computing power where we host our application. So, if we would want to support more users or improve response time, we should consider hosting our app somewhere with more resources for our app to use, or consider paying for a plan that provides more resources within Render.

Additionally, we should also consider possibly optimizing creating ride requests as that request type had a noticeably larger response time on average compared to other request types. Doing so would give us better response time without having to deploy our application somewhere else.
 
**Conclusion**
 
As seen above, our application successfully meets the baseline as it was able to handle 200+ requests per minute from 20 users without producing an error. However, we should consider where we host our app and optimizing some endpoints if we want it to be able to handle more than 6 req/sec, or about 360 requests per minute.
 
## Performance Investigation
 
See [`documents/profiling.md`](profiling.md)
 
## Security Analysis
 
- **Tool(s):** SonarCloud and Trivy
- **Where and how it runs:** Runs on every PR and must pass without errors before merging
- **Current results:** ![Screenshot](SonarCloudRun.png) A screenshot of the results of a recent SonarCloud run.
[Here](https://github.com/BisonRIdes/Comp4350Project/actions/runs/47732487917/job/146344847945#step:3:204) is a recent Trivy run.
 
**Most significant finding**
 
We have not had any recent detected vulnerabilities, but in the past we had issues with docker quality, such as not locking versions of dependencies. We resolved this in [PR #61](https://github.com/BisonRIdes/Comp4350Project/pull/61) by adding a `requirements.lock` file that has versions pinned to specific hashes.

**Security hardening beyond the scanners**

Neither Trivy nor SonarCloud flagged it, but Sprint 2 listed the lack of rate limiting as a known risk, so we added login rate limiting ([PR #123](https://github.com/BisonRIdes/Comp4350Project/pull/123), [issue #102](https://github.com/BisonRIdes/Comp4350Project/issues/102)). After 5 failed logins for one email within 15 minutes, `POST /auth/login` returns `429` and stops checking passwords for that email until the window passes. This protects against password guessing. A correct login clears the count, email capitalization can't be used to get around the limit, and parallel guesses can't slip past it. We count per email and not per IP because the frontend reaches the backend through the Vercel proxy, so every request has the same IP, and an IP-based limit would lock out every user at once. The new tests are in `backend/tests/test_auth.py`.

This only covers login. Other endpoints are not rate limited, and the failed-login counts are kept in the backend's memory, so they reset when it restarts.
 
## Docker / DockerHub
 
| What | Where |
| --- | --- |
| Dockerfile | [`backend/Dockerfile`](../backend/Dockerfile) |
| DockerHub image(s) | [bisonrides-api](https://hub.docker.com/r/popple2/bisonrides-api) |
| How the image is built / published | Merges to dev trigger the rebuild of the docker image and upload to dockerhub, and Render is set to build from the newest version of this image. |
 
## Deployment / CD
 
**Secrets and configuration**
 
- GitHub Actions secrets: `RENDER_DEPLOY_HOOK`, `SONAR_TOKEN`.
- Render environment variables: `DATABASE_URL`, `API_KEY`, `JWT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `FRONTEND_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
- Vercel environment variables: `API_URL` and `API_KEY` for the `/api` proxy, and `VITE_STRIPE_PUBLISHABLE_KEY`.
- No secrets are committed. `.env` files are gitignored, the `.env.example` files only hold placeholders, and Trivy scans every run for leaked secrets. Stripe only uses test keys.
- Every variable is described in [`backend/README.md`](../backend/README.md#setting-up-environment-variables) and [`Frontend/README.md`](../Frontend/README.md).
 
**Live Deployment**
 
| Part | Where |
| --- | --- |
| App | [app.bisonrides.me](https://app.bisonrides.me) (also [bisonrides.vercel.app](https://bisonrides.vercel.app)) |
| API | https://bisonrides-api.onrender.com ([`/docs`](https://bisonrides-api.onrender.com/docs), other routes need the API key) |
| Database | Supabase Postgres, through the session pooler |
 
  
**Test accounts:** 
 
As receiving the email for account verification may take a few minutes, here are the credentials for two pre-verified accounts. Both are registered as riders and drivers.
 
Username: Grader\
Email: Grader@myumanitoba.ca\
Password: S3cret!P@ssword
 
Username: Grader2\
Email: Grader2@myumanitoba.ca\
Password: S3cret!P@ssword2
 
**Suggested path through the app**

1. Log in as the first user (`Grader`).
2. Post a ride from the Post Ride page. Pick a starting address from the suggestions.
3. Log in as the second user (`Grader2`).
4. Find the ride and request to join it as the second user, including a detour.
5. Accept the request as the first user, from Notifications.
6. Pay for the ride as the second user. Use Stripe's test card `4242 4242 4242 4242`, any future expiry date, any CVC and any postal code. No real money moves.
7. Open the group chat between the two users and send a few messages.
8. Try editing your profile.
9. Try reviewing the other account as either user.
 
**Notes**
 
- Render's free tier sleeps when idle. The first request can take up to about a minute.
- Registration of a new account requires a link sent through an email. Receiving this email may take a few minutes.
 
## Final Documentation
  
### Architecture
 **Architecture (current)**

```mermaid
flowchart LR
    Browser["Browser<br/>React + TypeScript + Vite<br/>Leaflet map, route lines"]
    Proxy["/api proxy<br/>Vite dev server locally,<br/>Vercel function in production"]
    API["FastAPI backend<br/>Docker on Render<br/>routers: auth, users, rides,<br/>ride_requests, payments, payouts,<br/>ratings, chats, updates"]
    DB[("Supabase Postgres<br/>via session pooler")]
    Resend["Resend<br/>verification emails,<br/>payment receipts"]
    Stripe["Stripe (test mode)<br/>card payments, refunds,<br/>Connect Express driver accounts"]
    Photon["Photon<br/>address suggestions,<br/>reverse lookup"]
    OSM["OpenStreetMap<br/>map tiles, Nominatim<br/>(place names)"]
    OSRM["OSRM public server<br/>driving routes"]
    GH["GitHub Actions<br/>lint, backend tests on Postgres,<br/>frontend tests (Vitest),<br/>SonarCloud, Trivy, Docker build"]
    Vercel["Vercel<br/>frontend hosting"]

    Browser -->|"REST, Bearer token<br/>(polls /updates and chats)"| Proxy
    Proxy -->|"adds x-key header"| API
    API -->|"SQLAlchemy async"| DB
    API -->|HTTPS| Resend
    API -->|"create payment (destination charge),<br/>refund, driver onboarding"| Stripe
    Stripe -->|"webhook: payment succeeded"| API
    Browser -->|"card form (Stripe.js)"| Stripe
    Browser -->|"driver onboarding redirect<br/>(Stripe-hosted form)"| Stripe
    Browser -->|HTTPS| Photon
    Browser -->|HTTPS| OSM
    Browser -->|"route through start, detours, campus"| OSRM
    GH -->|"deploy hook on push to dev"| API
    Vercel -->|"serves app and proxy"| Browser
```

### Changes since Sprint 2

- **Stripe Connect payouts** Drivers now get paid. A new `payouts` router creates a Stripe Express account for each driver (`POST /payouts/onboarding`), reports whether it is `not_started`, `incomplete` or `active` (`GET /payouts/me`), and opens the driver's Stripe dashboard (`POST /payouts/dashboard`). Bank and identity details are entered on Stripe's own form and never reach our servers. Seat payments are now destination charges, so Stripe moves the money to the driver's account once the payment succeeds. A rider can only pay once the driver's payouts are `active` (otherwise `POST /requests/{id}/payment` returns 409). The frontend has a new Payouts page, and a new `driver_payout_accounts` table stores the link between a driver and their Stripe account. The webhook is unchanged.
- **Ratings.** A new `ratings` router and `ratings` table let riders and drivers rate each other after a ride (`PUT` to save a rating, `GET /rides/{id}/ratings/mine`, `GET /rides/{id}/ratings/people`, `GET /ratings/pending`, `GET /users/{id}/rating`). The frontend adds a Ratings page and rating summaries, and prompts for pending ratings.
- **Driving routes via OSRM** The map now draws the road route through the start, any detours and campus, with distance and driving time. The browser asks the public OSRM demo server directly. Requests are sent one at a time and cached, because it is a shared server. This replaces the **OpenRouteService** item from the Sprint 0 design with a free service that needs no API key. Detours are now visualized on the map, which was a known gap in Sprint 2.
- **Frontend tests** The frontend now has a Vitest and jsdom suite (components, hooks, lib and pages) with coverage. Sprint 2 listed this as the biggest risk.
- **Login rate limiting** Failed logins are counted per email (5 failures in 15 minutes), since every request arrives from the proxy's IP. The counts are in memory, so they reset when the server restarts. This only covers login. The rest of the API still has no rate limiting.
 
## Feedback Addressed Since Sprint 2
 
 
**Frontend testing**
 
The biggest gap in our app at the end of Sprint 2 was the absence of frontend tests, so we made multiple PRs to start adding tests for various portions of our frontend, which has already made it easier to confirm that any new frontend features do not break existing ones.
 
**Invalid link handling**

Invalid links direct to a page with either a link to a the home page, or if you are logged in a link to the dashboard.
 
## Final Team Reflection
  
**What design or architecture decision would you make differently if starting again?**
 
We would have included frontend testing from the initial creation of the app. While this would have slowed down the initial setup portion of the project, this would have set us up for success and would have been easier to maintain throughout the project and give us more time to learn it.
 
**Which technical practice had the largest positive impact on project quality?**
 
Requiring two reviewers on any PR to dev, and three for PRs to main meant that around half the team was guaranteed to have looked at any specific change to the code base, and meant that the knowledge of any changes was spread throughout the team members and verified that no technical knowledge was contained within only a single person's mind.
 
 
## Known Limitations

**New limitations found in Sprint 3**

- **Rate limiting only covers login.** Failed-login counts are kept in the backend's memory, so they reset whenever the server restarts. All other endpoints have no rate limiting.
- **Throughput ceiling.** In load testing, errors started appearing at about 6 req/sec (roughly 360 requests per minute). Average response times also crept upward over the course of the test, so sustained load is likely to be harder on the app than a short spike.
- **Slow ride requests.** `Request Ride` was noticeably slower than other request types, with some responses taking over 5000ms under load.
- **Hosting resources.** The backend runs on Render's free tier, which sleeps when idle, so the first request can take up to about a minute. The tier's limited compute is the likely cause of the errors seen in load testing.
- **Shared OSRM server.** Route previews depend on the public OSRM demo server, which is shared and has no uptime or performance guarantee. We send requests one at a time and cache results to be polite to it, but routes could slow down or fail if the server does.
- **Payments depend on driver onboarding.** Riders cannot pay until the driver's Stripe payouts are `active`, so a driver who hasn't finished onboarding blocks payment for their riders. Stripe is also only configured with test keys, so no real money moves.
- **Slow verification emails.** Account verification emails can take a few minutes to arrive.

**Deferred improvements**

- **End-to-end or contract tests** between the frontend and backend. A change to an API request or response could break a page without failing CI.
- **Real-browser map testing.** Tests only check what the app asks Leaflet to draw, not what actually appears on screen.
- **Tests against real Stripe behaviour**, including the driver payout flow.
- **Wider and persistent rate limiting.** Extend it beyond login and store the counts somewhere that survives restarts.
- **Optimizing ride request creation** and moving to hosting with more resources, so the app can handle more than about 6 req/sec.
- **Self-hosted or paid routing service** to replace the public OSRM demo server.
 
 
