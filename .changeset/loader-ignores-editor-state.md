---
'@atlas-composer/projection-loader': minor
---

The loader validates with `@atlas-composer/specification` 4.1.0 and accepts a format 1.2 file with an `editor` field, which it ignores, as `describeComposite` does. A loader older than 3.6.0 rejects a file that contains `editor`. The size limit of the main bundle goes from 8 KB to 9 KB, because the validator of the `editor` field adds 1.44 KB gzipped (8.74 KB in all).
