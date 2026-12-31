---
"gdrive-size-crawler": patch
---

Optimize extension memory footprint and lifecycle cleanup: replace `#globalItems` Map with Set, compact completed folder item maps in Memory-Light mode (on by default), and dispose crawler timers/listeners on content script invalidation.
