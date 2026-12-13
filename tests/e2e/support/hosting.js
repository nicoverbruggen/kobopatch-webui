// Keep the requested hostname in the browser, but serve the local build.
async function visitHost(page, hostname) {
    const origin = `https://${hostname}`;
    await page.route(`${origin}/**`, async (route) => {
        const { pathname, search } = new URL(route.request().url());
        const response = await page.request.get(pathname + search);
        await route.fulfill({ response });
    });
    await page.goto(origin);
}

module.exports = { visitHost };
