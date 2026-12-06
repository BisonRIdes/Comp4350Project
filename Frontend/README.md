# BisonRides Frontend

React + TypeScript app built with Vite. Everything below runs from the `Frontend` folder.

## 1. Prerequisites

- [Node.js](https://nodejs.org/) 20.19+ or 22.12+ (check with `node -v`)
- The backend's API key (ask the team), unless you also run the backend yourself

## 2. Install

```bash
cd Frontend
npm install
```

## 3. Configure

```bash
cp .env.example .env.local
```

Then fill in `.env.local` (it's gitignored, never commit it):

| Variable | What it does |
|----------|--------------|
| `API_TARGET` | Backend that `/api` requests go to. Defaults to the deployed API (`https://bisonrides-api.onrender.com`). Use `http://127.0.0.1:8000` for a local backend. |
| `API_KEY` | Backend API key, sent as the `x-key` header. Must match the backend you point at. |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key (`pk_test_...`). Optional: leave empty to hide payments. |

The browser never sees `API_KEY`: the Vite dev server proxies `/api/*` to `API_TARGET` and adds the key (see `vite.config.ts`). Restart `npm run dev` after editing `.env.local`.

### Using a local backend

Follow [backend/README.md](../backend/README.md) to start it with `uvicorn main:app --reload`, then set `API_TARGET=http://127.0.0.1:8000` and `API_KEY` to the value in `backend/.env`. Without `RESEND_API_KEY` the backend prints verification links in its terminal instead of emailing them, so you can sign up with any `@myumanitoba.ca` address.

## 4. Run

```bash
npm run dev
```

Open http://localhost:5173.

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run lint` | Lint with oxlint |
| `npm test` | Run the tests once (Vitest + Testing Library, jsdom) |
| `npm run test:watch` | Re-run tests on change |
| `npm run coverage` | Tests with a coverage report |

Tests sit next to the code they test (`*.test.ts(x)`); shared setup is in `src/test/setup.ts`.

## Deployment (Vercel)

`vercel.json` sends `/api/*` to the function in `api/proxy.ts`, which does the dev proxy's job in production, and every other path to `index.html`. Set these in Vercel → Settings → Environment Variables (Production and Preview):

- `API_URL`: the backend's base URL, e.g. `https://bisonrides-api.onrender.com`
- `API_KEY`: the backend's API key
- `VITE_STRIPE_PUBLISHABLE_KEY`: optional, as above

Note the name difference: locally it's `API_TARGET`, on Vercel it's `API_URL`.

## Notes: maps and address search (open TODO)

### What's done in the frontend

**Maps (Leaflet + OpenStreetMap).** The ride details page (`/rides/:rideId`, where riders request a seat) has a map at the top. The map shows where the ride starts, campus, and the driving route between them. The Find Ride page (`/dashboard`) lists rides on the left and shows the same rides on a map on the right (it follows the search and the "Filter by" choice). Clicking a dot opens that ride, and hovering a card highlights its dot and the other way round. The map code is in `src/components/RideMap.tsx`. It's loaded through `LazyRideMap.tsx` so Leaflet only downloads when a map is first shown.

**Driving routes.** Every ride map draws the fastest road route from where the ride starts to where it ends, from [OSRM](https://project-osrm.org) (free, no API key, OpenStreetMap data). Hovering a ride's dot also shows the route's length and driving time. `getRoute` takes the stops in order (start, any detours, end), so routes with extra stops work the same way. The public OSRM server is a shared demo server, so requests go one at a time and every route is remembered. Until a route loads, or if OSRM can't be reached, the map shows a dashed straight line instead. The code is in `src/lib/routing.ts` and `src/hooks/useRoutes.ts`.

**Address suggestions while typing.** When you type at least 3 letters into "Leaving from" on Post Ride or Edit Ride, or "From" or "To" on the dashboard search, a list of real addresses in Manitoba drops down, e.g. *Administration Building, 66 Chancellors Circle, Winnipeg, R3T 2N2*. Picking one gives us its exact coordinates. The suggestions come from [Photon](https://photon.komoot.io), which is free, needs no API key and uses the same OpenStreetMap data as the map. We didn't use Nominatim for this because its rules don't allow search-as-you-type. The code is in `src/components/AddressInput.tsx` and `src/lib/places.ts`.

- **Pick on map / Use my current location:** every address box also has these two buttons (icons on the dashboard search bar, links under the box on Post Ride and Edit Ride). "Pick on map" opens a map where you click to drop a pin and drag it to the exact spot. The pin's address is looked up with Photon's reverse search, and the place keeps the exact pin position. "Use my current location" asks the browser for your position (it asks permission the first time). Spots outside Manitoba are refused. Either way the result works exactly like picking from the list. The code is in `src/components/PickOnMapDialog.tsx`, `src/components/PickerMap.tsx` and `src/lib/location.ts`.
- **Post Ride:** the driver has to pick an address from the list. We send its coordinates as `origin_point`, so we no longer guess coordinates from whatever text was typed. We also send the full address as `origin_label`.
- **Edit Ride:** the box starts with the ride's current place name. Leaving it alone keeps the same start. If the driver changes it, they have to pick a new address from the list, and we send its coordinates and `origin_label` the same way.
- **Clicking a ride** (a card or its dot on any map): your own ride opens Edit Ride, anyone else's opens its details page to request a seat. This lives in `src/hooks/useOpenRide.ts`, so every list and map behaves the same.
- **Dashboard search:** if the rider picks a "From" address, we show rides that start within 5 km of it, nearest first. If they pick a "To" address, we show rides that end within 5 km of it. Each picked address gets a marker and a 5 km circle on the map. If they just type text without picking, that field matches ride names like before.
- **Where rides end:** the backend doesn't store a destination yet, so the frontend assumes every ride ends at the Fort Garry campus. Picking "University of Manitoba" near Fort Garry matches every ride. Picking somewhere else, like the Bannatyne campus or Polo Park, matches none, which is correct for now.

All of this works with the backend as it is today. Nothing in the backend has to change for it to run, and nothing errors.

### What the backend still needs to do

**Save the address the driver picked (`origin_label`).** The frontend already sends `origin_label` when posting or editing a ride, but the backend doesn't save it yet. It just ignores the field. Because of that, ride cards show a rough area name like "Regent" instead of the address the driver chose. We get that name by looking up the coordinates again in every rider's browser, which is slow and not very accurate. To fix it:

1. Add an `origin_label` text column (up to 255 characters, allowed to be empty) to the `Ride` model in `backend/models.py`.
2. Add `origin_label: str | None = None` to `CreateRideBody`, `RideOut` and `UpdateRideBody` in `backend/schemas.py`.
3. Pass `origin_label=body.origin_label` when creating the `Ride` in `backend/routers/rides.py`. Editing already copies every field that was sent, so `PATCH` works once the field is in `UpdateRideBody`.
4. Add a test that posts a ride with a label and gets the same label back.
5. **Update existing databases by hand.** `create_all` only creates missing tables, and never adds a new column to a table that already exists. On any database that already has a `rides` table (local copies and the deployed one), run `ALTER TABLE rides ADD COLUMN origin_label VARCHAR(255);`, or drop the table and let it be recreated.

Once that's done, the frontend shows the saved address automatically. Then `src/lib/geocode.ts` (the coordinates → name lookup) and the code that calls it in `src/hooks/useRides.ts` and `src/pages/EditRidePage.tsx` can be deleted.

**Later: destinations other than campus.** If rides should be able to go somewhere other than campus, the backend needs a `destination_point` (same GeoJSON format as `origin_point`) and a `destination_label`, saved the same way as above and returned in `RideOut`. The frontend already reads `destination_point` if it's there and searches by it. Post Ride would then also get a "Going to" address field like "Leaving from".

**Later:** `destination_label` is sent the same way and is also ignored for now. Real driving routes, distances and arrival times, instead of the straight dashed line, will come from OpenRouteService through the backend.
