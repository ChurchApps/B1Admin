# Website collections

In the Pages screen, open the site template picker. Choose Harbor, Hearth, Grove, Signal, Commons or Chapel. Select a page and switch between desktop and phone to see how columns stack. All five pages are regular editor pages. The sermons and groups blocks use the church's content. Events starts with editable examples. Choose a curated calendar to replace the sample event cards wherever they appear in new pages.

The preview shows illustrative data and the suggested palette. It approximates the layout using available fonts. Existing site palettes are preserved, and existing page URLs are skipped. The create action saves pages, navigation and sections in sequence. A failed request can leave partial content. Inspect the affected pages before retrying. Check the times, address, ministries, photos and events on the actual site before sharing it.

Run `node tests/template-gallery.mjs` from B1Admin with Playwright Chromium installed. This browser test uses a local API substitute and blocks network traffic. It checks keyboard navigation, layout widths, page payloads, calendar bindings, palette contrast, mobile column sizes, image descriptions, internal links and existing-page behavior. It does not exercise the public B1App renderer or download stock photos.

Each collection uses ordinary editable sections and class names prefixed with `wc-`. On creation, the picker appends the collection’s CSS under Appearance without removing the existing CSS, palette or fonts. Navigation rules apply on pages with the collection’s sections. The new styles do not retrofit pages created from earlier versions. For an exact preview of each design’s colors and type, start with an empty site.

The two WebP images per collection under `public/site-templates` are AI-generated illustrations of fictional congregations. The templates load them from the public B1Admin site, including on source installations. Replace them with the church’s own photos before publication or for offline use. Review all example service times and event details.
