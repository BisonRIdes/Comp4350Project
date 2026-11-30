# Targeted Performance Investigation: Account Creation

## What I investigated and why

I chose to profile account creation (`POST /users`) because it combines two potentially expensive operations. It makes several round trips to the database (a duplicate check, an insert and a commit), and it hashes the user's password with scrypt. It is also the first request every new user makes.

## Approach

I used **pyinstrument** to profile a single request. I added it to the backend as temporary middleware that wraps the request, ran the backend locally against the real Supabase database, and sent one typical valid account-creation request. I saved the resulting call-tree report, shown below.

The verification email was not included in the measurement. When running locally the email is only logged rather than sent, and in production its speed depends on an external email provider.

![profiler results](profiling.png)

## What I observed

The request took **0.545 s** in total inside `create_account`:

| Step | Time | Share of request |
|---|---|---|
| Connect + duplicate-check `SELECT` (`AsyncSession.scalar`) | 0.342 s | ~63% |
| `INSERT` + `COMMIT` (`AsyncSession.commit`) | 0.180 s | ~33% |
| Password hashing (`hash_password`) | 0.023 s | ~4% |

Password hashing, which I expected to be slow, was much faster than anticipated. Almost all of the time went to the database. The first query takes nearly twice as long as the insert and commit even though both involve network round trips. This appears to be because the first query must also open a brand-new connection to the database. The backend uses SQLAlchemy's `NullPool`, so every request opens a fresh connection (TCP, TLS and authentication) before it can run anything. From the numbers, this setup cost appears to be roughly 0.25 s per request.

## Is it fixable within the current project?

Not without a trade-off. The backend connects through Supabase's Session pooler, and Supabase's own guidance is to disable client-side pooling in that setup, which is why the project uses `NullPool`. There are two ways to reduce the cost, and neither suits this project:

- **Client-side connection pooling** would reuse connections, but it goes against Supabase's recommendation, and idle connections would use up the limited connection slots on the pooler.
- **Hosting the backend close to the database** (same platform or region) would reduce latency for every query, but this is not possible for free with our current platform choices.

Password hashing is deliberately slow for security reasons, and at about 23 ms it is already cheap and runs in a worker thread (`asyncio.to_thread`), so it does not block the server. There is nothing worth changing there.

## What I learned

- Intentionally slow password hashing is cheap compared to the network cost of talking to a remote database. At our expected traffic it is not a concern.
- The largest single cost is opening a new database connection on every request, and this comes from an informed configuration choice (`NullPool` with the Supabase pooler) rather than a bug.
- I made no code changes as a result of this investigation. The profiling middleware was temporary and was removed afterwards.