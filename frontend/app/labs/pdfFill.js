// pdf.js's "legacy" build still expects this one. Loaded before it, in the page (pdfText.ts) and at the top of its worker
// (scripts/copy-reader-assets.mjs on the web, native/scripts/reader-assets.mjs on Android).
Promise.withResolvers ??= function () {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
