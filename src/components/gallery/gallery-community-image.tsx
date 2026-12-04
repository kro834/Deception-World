import { useState, type ComponentPropsWithRef } from "react";
import type { GalleryCollectionArtwork } from "./gallery-community-client";

function failedCommunityImageSource(image: HTMLImageElement, candidates: readonly string[]) {
  const failed = image.currentSrc || image.src;
  return candidates.find((url) => new URL(url, image.baseURI).href === failed);
}

/** Keep signed originals out of responsive selection; use them after derivative failures. */
export function GalleryCommunityImage({
  work,
  responsive,
  ...props
}: Omit<ComponentPropsWithRef<"img">, "src" | "srcSet"> & {
  work: GalleryCollectionArtwork;
  responsive?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const variants = work.communityVariants?.filter(({ url }) => !failed.includes(url)) ?? [];
  const src = variants[0]?.url ?? work.full;
  const srcSet = responsive
    ? variants.map(({ url, width }) => `${url} ${width}w`).join(", ")
    : undefined;
  return (
    <img
      {...props}
      src={src}
      srcSet={srcSet}
      onError={(event) => {
        const candidate = failedCommunityImageSource(
          event.currentTarget,
          variants.map(({ url }) => url),
        );
        if (candidate)
          setFailed((current) => (current.includes(candidate) ? current : [...current, candidate]));
        else props.onError?.(event);
      }}
    />
  );
}
