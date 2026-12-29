# Mobile render viewport

The desktop output stays fixed. On coarse pointers the renderer measures the
largest of the large viewport, inner height and orientation-adjusted screen
height. The difference from the initial visible height plus 32 CSS pixels is
rendered on each side. The measurement is retained until the width changes.

Safari can report a zero top safe inset while clipping pixels above document
origin. The absolute canvas starts at document y=0. The content has matching
top padding and the initial scroll offset equals that padding, so the visible
Hero starts at viewport y=0. The document is not a user scroll surface; its scroll offset is pinned to the upper extension. A persistent scrollport inside LiquidTransition owns user scrolling on all routes. Hero disables scrolling on that scrollport. Lenis targets the scrollport, not the document, and native touch scrolling is retained. The initial loader covers this same document area.
Controls keep their own safe insets.

Both GPU backends retain native DPR. The extended camera projection preserves
the logical viewport's focal length. Text and glass coordinates include the
upper extension. The ring uses the canvas bounding rectangle.

Run the viewport unit tests and browser suite, then check the status bar and
bottom toolbar on iOS Safari. Chromium only tests document geometry.
