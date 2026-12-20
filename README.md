# Vynaro Prime Admin Panel

A small Node.js + Express + MongoDB admin application for managing Buy, Projects, Commercial, and Luxury listings.

## Setup

1. Enter the `admin-panel` directory.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `MONGODB_URI` to the provided MongoDB connection string and choose a private `ADMIN_KEY`.
5. Set `AGENT_KEY_ENCRYPTION_SECRET` to a private random value of at least 32 characters. Keep it stable and backed up; agent keys in MongoDB are encrypted with it.
6. Start with `npm run dev`.
7. Open `http://localhost:8787`, sign in as Admin, and create agents in the Agents page. Each agent needs a unique key of 12–256 characters.

The MongoDB connection string is intentionally read from `.env` and is not committed to the repository.

## Vercel deployment

Deploy the repository as a Vercel project and add `MONGODB_URI`, `ADMIN_KEY`, and `AGENT_KEY_ENCRYPTION_SECRET` under Project Settings → Environment Variables. Redeploy after adding or changing any variable. Vercel uses `api/index.js` as the serverless entrypoint. Uploaded files use Vercel's temporary `/tmp` directory and can disappear between invocations, so use a persistent object-storage provider for production image uploads.

Admins can manage every listing, amenity, and lead, export leads as an Excel-compatible CSV from the Leads page, and create/edit agent names and login keys from the Agents page. Agent keys are encrypted at rest and shown only in the admin interface. Keep `AGENT_KEY_ENCRYPTION_SECRET` unchanged; changing it without first re-encrypting stored keys prevents them from being recovered. If a saved key cannot be decrypted, restore the original secret to recover it or reset that agent's key from the Agents page. Agents can create listings and amenities, view all amenity names, and edit only their own listings; they cannot delete listings or edit/delete amenities. The admin dashboard displays each listing's poster and can filter any collection by agent or admin. Agent entries still present in the legacy `AGENT_KEYS_JSON` setting remain usable and can be imported from the Agents page by matching their existing ID; remove those entries from the environment after importing. Existing listings without ownership data remain admin-owned.

## Application structure

The Express application is split by responsibility: `config/` owns environment and MongoDB setup; `models/` contains one Mongoose model per collection; `routes/` maps the existing API paths to `controllers/`; `services/` contains authentication, agent, property, and image operations; `middleware/` handles access checks, database readiness, uploads, and errors; and `validators/` contains property and agent request validation. Root `app.js` configures Express and static files, while `server.js` starts the local server. `api/index.js` exports the same app for Vercel. Property images remain embedded in MongoDB property documents.

## Listing fields

The admin form supports category, listing type, and one Possession year dropdown that offers years for under-construction properties or Ready to Move for other listing types. It also supports numeric price amount with K (thousand), Lac (lakhs), or Cr unit, BHK, built-up area, furnishing, numeric parking spaces and floor, description, database-managed amenity checkboxes, up to 12 images, featured state, and published state. JPEG, PNG, GIF, WebP, and AVIF images are accepted; images are compressed to JPEG in the browser before upload. Manage amenity names from the Amenities collection in the admin sidebar; property records continue to store selected amenity names as strings. Listing types include For Sale, Under Construction, Ready to Move, New Launch, and Resale. Prices are normalized to a consistent `₹... K`, `₹... Lac`, or `₹... Cr` display format, and BHK, area, furnishing, possession year or status are combined into the storefront metadata line. Uploaded images are stored as binary data in MongoDB and served through `/api/images/:propertyId/:index`. The upload request is limited to 3.5 MB to stay within Vercel's request limit.

## Tests

Run `npm test` to execute the Node.js built-in API and permissions tests. The suite uses mocked database methods and does not connect to MongoDB.

## Storefront integration

The storefront fetches `/api/properties/public` on load. Published records are placed into their matching Buy, Projects, Commercial, or Luxury collection, and image URLs are resolved through the admin server. Demo listings remain as fallback content when the admin server is unavailable.
# Vynaro-Admin-Panel
