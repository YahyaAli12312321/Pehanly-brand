
'use strict';

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const dist = resolve(root, 'dist');

mkdirSync(dist, { recursive: true });


function loadDotEnv() {
  const file = resolve(root, '..', 'backend', '.env');

  if (!existsSync(file)) {
    console.warn('[sitemap] backend/.env file not found');
    return {};
  }

  console.log('[sitemap] Loading environment from backend/.env');

  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((line) =>
        line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/),
      )
      .filter(Boolean)
      .map((match) => [
        match[1],
        match[2].replace(/^["']|["']$/g, ''),
      ]),
  );
}


const env = { ...loadDotEnv(), ...process.env };

const site = (env.VITE_SITE_URL || '').replace(/\/+$/, '');
const api = (env.SITEMAP_API_URL || '').replace(/\/+$/, '');

const urls = [
  '/',
  '/shop',
  '/wholesale',
  '/custom-manufacturing',
  '/printing-branding',
  '/about',
].map((loc) => ({ loc }));

async function getJson(path) {
  const response = await fetch(`${api}${path}`, {
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }

  return response.json();
}

async function addShopCategories() {
  const body = await getJson('/catalog/categories');

  if (!Array.isArray(body.data)) {
    throw new Error('Invalid catalog categories response');
  }

  body.data.forEach((category) => {
    if (category.slug) {
      urls.push({ loc: `/shop/${category.slug}` });
    }
  });
}

async function addProducts() {
  let page = 1;

  while (true) {
    const body = await getJson(
      `/catalog/products?limit=60&page=${page}`,
    );

    if (!Array.isArray(body.data)) {
      throw new Error(`Invalid products response on page ${page}`);
    }

    body.data.forEach((product) => {
      if (product.slug) {
        urls.push({ loc: `/product/${product.slug}` });
      }
    });

    const totalPages = Number(body.meta?.totalPages || 1);

    if (page >= totalPages) break;

    page += 1;
  }
}

async function addManufacturingCategories() {
  let page = 1;

  while (true) {
    const body = await getJson(
      `/manufacturing/categories?limit=100&page=${page}`,
    );

    if (!Array.isArray(body.data)) {
      throw new Error(
        `Invalid manufacturing categories response on page ${page}`,
      );
    }

    body.data.forEach((category) => {
      if (category.slug) {
        urls.push({
          loc: `/custom-manufacturing/${category.slug}`,
        });
      }
    });

    const totalPages = Number(body.meta?.pages || 1);

    if (page >= totalPages) break;

    page += 1;
  }
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function generateSitemap() {
  if (!site) {
    throw new Error('VITE_SITE_URL is not configured');
  }

  if (api) {
    console.log('[sitemap] Fetching public storefront URLs...');

    await addShopCategories();
    await addProducts();
    await addManufacturingCategories();
  } else {
    console.warn(
      '[sitemap] SITEMAP_API_URL missing. Generating static URLs only.',
    );
  }

  const uniqueUrls = [...new Set(urls.map((item) => item.loc))];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${uniqueUrls
  .map(
    (path) =>
      `  <url><loc>${escapeXml(site + path)}</loc></url>`,
  )
  .join('\n')}
</urlset>
`;

  writeFileSync(resolve(dist, 'sitemap.xml'), xml, 'utf8');

  console.log(`[sitemap] Generated ${uniqueUrls.length} URLs`);
}

async function generateRobots() {
  const robots = `User-agent: *
Allow: /
Disallow: /cart
Disallow: /checkout
Disallow: /order-confirmation
Disallow: /account
Disallow: /track-order
Disallow: /wishlist
Disallow: /*?q=
Disallow: /*?sort=

Sitemap: ${site}/sitemap.xml
`;

  writeFileSync(resolve(dist, 'robots.txt'), robots, 'utf8');
}

async function main() {
  await generateSitemap();
  await generateRobots();

  writeFileSync(
    resolve(dist, '_redirects'),
    '/*    /index.html   200\n',
    'utf8',
  );

  console.log('[postbuild] SEO files generated successfully.');
}

main().catch((error) => {
  console.error('[postbuild] Failed:', error);
  process.exit(1);
});
