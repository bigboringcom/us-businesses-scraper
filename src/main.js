import { PlaywrightCrawler, log } from 'crawlee';
import { Actor } from 'apify';

await Actor.init();

const input = await Actor.getInput() || {};
const maxItems = input.maxItems || 500;
const maxRunTimeMinutes = input.maxRunTimeMinutes || 5;

const START_URLS = [
    'https://www.hotfrog.com/search/us/dentists',
    'https://www.hotfrog.com/search/us/plumbing',
    'https://www.hotfrog.com/search/us/restaurants',
    'https://www.hotfrog.com/search/us/legal-services',
    'https://www.hotfrog.com/search/us/real-estate',
    'https://www.hotfrog.com/search/us/health-care',
];

const NOISE = ['login', 'register', 'add business', 'claim this business', 'review now', 'message business', 'privacy', 'terms', 'hotfrog', 'popular searches', 'show details', 'accept all', 'decline all', 'cookie'];
let totalItems = 0;

const proxyConfiguration = await Actor.createProxyConfiguration({ useApifyProxy: true });

const crawler = new PlaywrightCrawler({
    proxyConfiguration,
    maxRequestRetries: 2,
    maxConcurrency: 2,
    navigationTimeoutSecs: 45,
    requestHandlerTimeoutSecs: 60,
    headless: true,

    async requestHandler({ page, request }) {
        if (totalItems >= maxItems) return;

        await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
        await page.waitForTimeout(2000);

        // Dismiss cookie banner — Hotfrog requires this before showing listings
        try {
            for (const sel of ['button:has-text("ACCEPT ALL")', 'button:has-text("Accept All")', 'button:has-text("Accept")', '[class*="accept"]']) {
                const btn = page.locator(sel).first();
                if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
                    await btn.click().catch(() => {});
                    log.info('Clicked cookie consent');
                    break;
                }
            }
        } catch {}

        // Wait for listings to appear after consent
        await page.waitForTimeout(4000);
        await page.waitForSelector('a[href^="tel:"], a[href*="/company/"]', { timeout: 15000 }).catch(() => {});

        log.info(`Processing: ${request.url}`);

        // Extract businesses directly from page
        const businesses = await page.evaluate((noise) => {
            const results = [];
            // Find all tel: links and extract from their parent cards
            document.querySelectorAll('a[href^="tel:"]').forEach(telLink => {
                const phone = telLink.getAttribute('href').replace('tel:', '').replace('+1', '').trim();
                if (phone.replace(/\D/g, '').length < 7) return;

                const card = telLink.closest('div, li, article, section');
                if (!card) return;

                // Name from heading links
                const nameEl = card.querySelector('h3 a, h2 a, h4 a') || card.querySelector('a[href*="/company/"]');
                let name = nameEl ? nameEl.textContent.trim() : '';
                if (!name || name.length < 3) return;
                if (noise.some(n => name.toLowerCase().includes(n))) return;

                // Address
                const cardText = card.textContent;
                let address = '';
                const addrMatch = cardText.match(/(\d+[^,]+,\s*[A-Za-z\s]+,\s*[A-Z]{2},?\s*\d{5}(?:-\d{4})?)/);
                if (addrMatch) address = addrMatch[1].trim();

                // Description
                let description = '';
                const descEl = card.querySelector('p');
                if (descEl) description = descEl.textContent.trim().slice(0, 200);

                results.push({ name, phone, address: address || 'Not Found', description });
            });
            return results;
        }, NOISE);

        for (const biz of businesses) {
            if (totalItems >= maxItems) break;
            await Actor.pushData({ ...biz, website: 'Not Found', sourceUrl: request.url });
            totalItems++;
        }

        log.info(`✅ Extracted ${businesses.length} from ${request.url} (total: ${totalItems})`);

        // Pagination — find next page links
        if (totalItems < maxItems) {
            const nextLinks = await page.evaluate(() => {
                const links = [];
                document.querySelectorAll('a[href*="/search/us/"]').forEach(a => {
                    const href = a.getAttribute('href');
                    if (href && href.match(/\/\d+$/)) links.push(href.startsWith('http') ? href : `https://www.hotfrog.com${href}`);
                });
                return [...new Set(links)].slice(0, 3);
            });
            for (const url of nextLinks) await crawler.addRequests([{ url }]);
        }
    },
});

setTimeout(() => { log.warning(`Max run time ${maxRunTimeMinutes}m reached.`); crawler.teardown(); }, maxRunTimeMinutes * 60 * 1000);
log.info('Starting US Businesses Scraper (Hotfrog - Playwright)...');
await crawler.run(START_URLS);
log.info(`🎉 Done. Total: ${totalItems}`);
await Actor.exit();
