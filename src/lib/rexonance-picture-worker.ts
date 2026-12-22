/* Decodes a picture the page already has, away from the page's own thread
   (src/lib/rexonance-page-matter.ts): it comes from the browser's cache and
   goes back at the size it is printed at. */
type Order = { url: string; width: number; height: number };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Order>) => void) | null;
  postMessage(message: ImageBitmap | null, transfer?: Transferable[]): void;
};

scope.onmessage = async ({ data: { url, width, height } }) => {
  try {
    const answer = await fetch(url, { cache: "force-cache" });
    if (!answer.ok) throw new Error(String(answer.status));
    const bitmap = await createImageBitmap(await answer.blob(), {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "medium",
    });
    scope.postMessage(bitmap, [bitmap]);
  } catch {
    // The page prints from its own element instead.
    scope.postMessage(null);
  }
};
