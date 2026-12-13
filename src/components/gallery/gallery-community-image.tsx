import { useCallback, useState, type ComponentPropsWithRef } from "react";
import type { GalleryCollectionArtwork } from "./gallery-community-client";

function failedCommunityImageSource(image: HTMLImageElement, candidates: readonly string[]) {
  const failed = image.currentSrc || image.src;
  return candidates.find((url) => new URL(url, image.baseURI).href === failed);
}

/** Keep signed originals out of responsive selection; use them after derivative failures. */
export function GalleryCommunityImage({
  work,
  responsive,
  onSettled,
  ...props
}: Omit<ComponentPropsWithRef<"img">, "src" | "srcSet"> & {
  work: GalleryCollectionArtwork;
  responsive?: boolean;
  onSettled?: (settled: boolean) => void;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const variants = work.communityVariants?.filter(({ url }) => !failed.includes(url)) ?? [];
  const src = variants[0]?.url ?? work.full;
  const srcSet = responsive
    ? variants.map(({ url, width }) => `${url} ${width}w`).join(", ")
    : undefined;
  const recover = useCallback(
    (image: HTMLImageElement) => {
      const candidate = failedCommunityImageSource(
        image,
        work.communityVariants?.map(({ url }) => url) ?? [],
      );
      if (!candidate) return false;
      setFailed((current) => (current.includes(candidate) ? current : [...current, candidate]));
      return true;
    },
    [work.communityVariants],
  );
  const inspect = useCallback(
    (image: HTMLImageElement | null) => {
      // A featured print may already have settled before event handlers ran.
      if (!image?.complete || !image.currentSrc) return;
      if (image.naturalWidth || !recover(image)) onSettled?.(true);
    },
    [onSettled, recover],
  );
  return (
    <img
      key={onSettled ? srcSet || src : undefined}
      {...props}
      data-artwork-fallback={onSettled && variants.length ? "true" : undefined}
      ref={onSettled ? inspect : props.ref}
      src={src}
      srcSet={srcSet}
      onLoad={(event) => {
        props.onLoad?.(event);
        onSettled?.(true);
      }}
      onError={(event) => {
        if (recover(event.currentTarget)) return;
        props.onError?.(event);
        onSettled?.(true);
      }}
    />
  );
}
