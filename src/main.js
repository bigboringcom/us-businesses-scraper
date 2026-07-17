import { CheerioCrawler, log } from 'crawlee';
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

const NOISE = ['login', 'register', 'add business', 'claim this business', 'review now', 'message business', 'privacy', 'terms', 'hotfrog', 'popular searches', 'show details'];
let totalItems = 0;

const crawler = new CheerioCrawler({
    maxRequestRetries: 2,
    maxConcurrency: 3,
    async requestHandler({ $, request, enqueueLinks }) {
        if (totalItems >= maxItems) return;

        const isDetailPage = request.userData.type === 'detail' || request.url.includes('/company/');

        if (isDetailPage) {
            log.info(`Detail: ${request.url}`);
            let name = $('h1, h2').first().text().trim();
            if (!name || name.length < 3) name = $('title').text().replace(/\s*[-|].*$/, '').trim();
            if (!name || name.length < 3 || NOISE.some(n => name.toLowerCase().includes(n))) return;

            let phone = '';
            $('a[href^="tel:"]').each((_, el) => {
                const p = ($(el).attr('href') || '').replace('tel:', '').replace('+1', '').trim();
                if (p.replace(/\D/g, '').length >= 7) { phone = p; return false; }
            });

            let address = '';
            const bodyText = $('body').text();
            const addrMatch = bodyText.match(/(\d+[^,]+,\s*[A-Za-z\s]+,\s*[A-Z]{2},?\s*\d{5}(?:-\d{4})?)/);
            if (addrMatch) address = addrMatch[1].trim();

            let website = '';
            $('a[href^="http"]').each((_, el) => {
                const href = $(el).attr('href') || '';
                if (!href.includes('hotfrog.com') && !href.includes('facebook.com') && !href.includes('google.com') && !href.includes('twitter.com') && !href.includes('yext.com') && !href.includes('locafy.com')) {
                    website = href; return false;
                }
            });

            let description = $('meta[name="description"]').attr('content') || '';
            description = description.slice(0, 200);

            await Actor.pushData([{ name, phone: phone || 'Not Found', address: address || 'Not Found', website: website || 'Not Found', description, sourceUrl: request.url }]);
            totalItems++;
            log.info(`✅ ${name} | ${phone || 'no phone'}`);
            return;
        }

        // LISTING PAGE — extract directly from cards
        log.info(`Listing: ${request.url}`);
        let extracted = 0;

        const phoneLinks = $('a[href^="tel:"]').toArray();
        for (const el of phoneLinks) {
            if (totalItems + extracted >= maxItems) break;
            const phoneLink = $(el);
            const phone = (phoneLink.attr('href') || '').replace('tel:', '').replace('+1', '').trim();
            if (phone.replace(/\D/g, '').length < 7) continue;

            const card = phoneLink.closest('div, li, article, section');
            let name = card.find('h3 a, h2 a, h4 a').first().text().trim();
            if (!name) name = card.find('a[href*="/company/"]').first().text().trim();
            if (!name || name.length < 3 || NOISE.some(n => name.toLowerCase().includes(n))) continue;

            const cardText = card.text();
            let address = '';
            const addrMatch = cardText.match(/(\d+[^,]+,\s*[A-Za-z\s]+,\s*[A-Z]{2},?\s*\d{5}(?:-\d{4})?)/);
            if (addrMatch) address = addrMatch[1].trim();

            let description = '';
            const descEl = card.find('p, .description').first();
            if (descEl.length) description = descEl.text().trim().slice(0, 200);

            await Actor.pushData([{ name, phone, address: address || 'Not Found', website: 'Not Found', description, sourceUrl: request.url }]);
            extracted++;
        }

        totalItems += extracted;
        log.info(`✅ Extracted ${extracted} from ${request.url} (total: ${totalItems})`);

        // Pagination
        if (totalItems < maxItems) {
            $('a[href*="/search/us/"]').each((_, el) => {
                const href = $(el).attr('href') || '';
                if (href.match(/\/\d+$/)) {
                    const fullUrl = href.startsWith('http') ? href : `https://www.hotfrog.com${href}`;
                    crawler.addRequests([{ url: fullUrl }]);
                }
            });
        }
    },
});

setTimeout(() => { log.warning(`Max run time ${maxRunTimeMinutes}m reached.`); crawler.teardown(); }, maxRunTimeMinutes * 60 * 1000);
log.info('Starting US Businesses Scraper (Hotfrog)...');
await crawler.run(START_URLS);
log.info(`🎉 Done. Total: ${totalItems}`);
await Actor.exit();
