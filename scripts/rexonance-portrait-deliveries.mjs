// Exact public files for the three paintings, including the form archive,
// search cards and High's next-episode preview.
export const REXONANCE_PORTRAIT_DELIVERIES = Object.freeze([
  ...["saga-pickup", "max", "ultra"].flatMap((name) => {
    const stem = `/rider-rexonance-${name}-20261221`;
    const form = name === "saga-pickup" ? "saga-rexonance" : `saga-rexonance-${name}`;
    return [
      `${stem}.webp`,
      ...[640, 960, 1086].map((width) => `${stem}-delivery-${width}.webp`),
      `/archive-media/thumbs/${form}-20261221.webp`,
      ...[480, 960].map((width) => `/record-art/${form}-20261221-${width}.webp`),
    ];
  }),
  "/episodes/previews/rider-rexonance-saga-pickup-20261221-288.webp",
]);
