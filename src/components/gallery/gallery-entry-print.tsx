import { useLayoutEffect, useRef } from "react";
import { rememberGalleryNativeLoad } from "./gallery-image-delivery";

declare global {
  interface Window {
    __galleryEntryPrint?: { id: string; image: HTMLImageElement };
  }
}

/** React owns the host. The parser-started image keeps its request, decoded
 * pixels and native responsive selection when the gallery adopts it. */
export function GalleryEntryPrint({
  image, alt, full, onSettled, onDetach,
}: {
  image: HTMLImageElement;
  alt: string;
  full: string;
  onSettled: (settled: boolean) => void;
  onDetach?: () => void;
}) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const container = host.current!;
    const settle = () => {
      if (image.naturalWidth) rememberGalleryNativeLoad(full, image.currentSrc);
      onSettled(true);
    };
    image.alt = alt;
    image.addEventListener("load", settle);
    image.addEventListener("error", settle);
    container.appendChild(image);
    if (image.complete) settle();
    return () => {
      image.removeEventListener("load", settle);
      image.removeEventListener("error", settle);
      if (image.parentElement === container) {
        container.removeChild(image);
        onDetach?.();
      }
    };
  }, [image, alt, full, onSettled, onDetach]);
  return <span ref={host} style={{ display: "contents" }} />;
}
