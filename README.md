# Vynaro Prime Admin Panel

A small Node.js + Express + MongoDB admin application for managing Buy, Projects, Commercial, and Luxury listings.

## Setup

1. Enter the `admin-panel` directory.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `MONGODB_URI` to the provided MongoDB connection string and choose a private `ADMIN_KEY`.
5. Start with `npm run dev`.
6. Open `http://localhost:8787`.

The MongoDB connection string is intentionally read from `.env` and is not committed to the repository.

## Vercel deployment

Deploy the repository as a Vercel project and add `MONGODB_URI` and `ADMIN_KEY` under Project Settings → Environment Variables. Redeploy after adding or changing either variable. Vercel uses `api/index.js` as the serverless entrypoint. Uploaded files use Vercel's temporary `/tmp` directory and can disappear between invocations, so use a persistent object-storage provider for production image uploads.

## Listing fields

The admin form supports category, listing type, possession year for under-construction properties, numeric price amount with K (thousand), Lac (lakhs), or Cr unit, BHK, built-up area, furnishing, description, amenity checkboxes, up to 12 images, featured state, and published state. Listing types include For Sale, Under Construction, Ready to Move, New Launch, and Resale. Prices are normalized to a consistent `₹... K`, `₹... Lac`, or `₹... Cr` display format, and BHK, area, furnishing, and possession year are combined into the storefront metadata line. Uploaded images are compressed in the browser, stored as binary data in MongoDB, and served through `/api/images/:propertyId/:index`. The upload request is limited to 3.5 MB to stay within Vercel's request limit.

## Storefront integration

The storefront fetches `/api/properties/public` on load. Published records are placed into their matching Buy, Projects, Commercial, or Luxury collection, and image URLs are resolved through the admin server. Demo listings remain as fallback content when the admin server is unavailable.
# Vynaro-Admin-Panel
