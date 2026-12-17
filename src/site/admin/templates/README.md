# Website collections

In the Pages screen, open the site template picker. Choose Harbor, Hearth, Grove, Signal, Commons or Chapel. Select a page and switch between desktop and phone to see how columns stack. All five pages are regular editor pages. The sermons and groups blocks use the church's content. Events starts with editable examples. Choose a curated calendar to replace the sample event cards wherever they appear in new pages.

The preview shows illustrative data and the suggested palette. It approximates the layout using available fonts. Existing site palettes are preserved, and existing page URLs are skipped. The create action saves pages, navigation and sections in sequence. A failed request can leave partial content. Inspect the affected pages before retrying. Check the times, address, ministries, photos and events on the actual site before sharing it.

Run `node tests/template-gallery.mjs` from B1Admin with Playwright Chromium installed. This browser test uses a local API substitute and blocks network traffic. It checks keyboard navigation, layout widths, page payloads, calendar bindings, palette contrast, mobile column sizes, image descriptions, internal links and existing-page behavior. It does not exercise the public B1App renderer or download stock photos.
