import { GALLERY_ARTWORKS, GALLERY_DEFAULT_ARTWORK } from "./gallery-data.ts";
import { GALLERY_FEATURE_KEY } from "./gallery-feature.ts";
import { galleryStageSizes } from "./gallery-image-delivery.ts";

// Deduplicate the published URLs by their file naming pattern, retaining any
// exceptional paths as literals. The browser expands only the selected work.
const sourcePatterns: string[] = [];
function patternIndex(source: string, id: string) {
  const pattern = source.replaceAll(`/gallery/${id}-`, "/gallery/{id}-");
  let index = sourcePatterns.indexOf(pattern);
  if (index === -1) index = sourcePatterns.push(pattern) - 1;
  return index;
}
const catalogue = Object.fromEntries(GALLERY_ARTWORKS.map((artwork) => [
  artwork.id,
  [
    patternIndex(artwork.medium, artwork.id),
    patternIndex(artwork.fullSrcSet ?? artwork.srcSet, artwork.id),
    artwork.width,
    artwork.height,
  ],
]));

// A personal choice stays private to this browser. The inline lookup contains
// only public catalogue sources. A saved upload needs the collection response
// to confirm it is still available and obtain its current signed image URL.
export const GALLERY_HERO_PRELOAD_SCRIPT = `(function(){
  if(document.currentScript)document.currentScript.remove();
  if(document.readyState!=="loading"||location.pathname.replace(/\\/+$/,"")!=="/gallery")return;
  var choice;
  try{choice=localStorage.getItem(${JSON.stringify(GALLERY_FEATURE_KEY)});}catch(_){return;}
  var id=choice||${JSON.stringify(GALLERY_DEFAULT_ARTWORK.id)};
  if(window.__galleryEntryPrint)return;
  var catalogue=${JSON.stringify(catalogue)};
  if(!Object.prototype.hasOwnProperty.call(catalogue,id))return;
  var image=catalogue[id], patterns=${JSON.stringify(sourcePatterns)};
  var stageSizes=(${galleryStageSizes.toString()});
  function source(index){return patterns[index].replaceAll("{id}",id);}
  var print=new Image(image[2],image[3]);
  print.fetchPriority="high";
  print.decoding="async";
  print.sizes=stageSizes(image[2],image[3]);
  print.srcset=source(image[1]);
  print.src=source(image[0]);
  window.__galleryEntryPrint={id:id,image:print};
  if(print.decode)print.decode().catch(function(){});
})();`;
