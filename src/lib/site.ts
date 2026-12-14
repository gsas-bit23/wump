// Public base URL used for canonical links, robots and sitemap.
// NEXT_PUBLIC_SITE_URL wins; on Vercel the production domain is used; otherwise the live deployment.
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://wump-chi.vercel.app")
).replace(/\/+$/, "");

export const SITE_NAME = "wump";
export const canonical = (path: string) => `${SITE_URL}${path === "/" ? "" : path}` || SITE_URL;
