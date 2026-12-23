/** Where the face stands in each person's picture: the square their disc shows
 * (left, top, side), then the picture's height, all in hundredths of its
 * width. Every width of a picture has the same framing, so one square serves
 * them all. Read off the pictures by eye. */
export const FACES: Record<string, readonly [number, number, number, number]> = {
  "dossier:cipher": [18.7, 0, 50.6, 125],
  "dossier:zeus": [18, 0, 54, 77.6],
  "dossier:lejas": [8.4, 1.8, 81.1, 124.8],
  "dossier:opus": [19.6, 0, 53.9, 133],
  "dossier:dante": [34.6, 0, 28.8, 125],
  "dream-person:ciel": [26.9, 1.4, 45.2, 150.6],
  "dream-person:keiya": [22.1, 0, 60.8, 132.6],
  "dream-person:kaisaku": [18.7, 0, 80.6, 98.7],
  "person:yuma": [24, 0, 52, 133.3],
  "person:bell": [21, 0, 65.1, 150],
  "person:roa": [18.9, 0, 70.2, 150],
  "person:rex": [37.5, 0, 48, 150],
  "person:reemu": [16.3, 11.6, 62.4, 177.8],
  "person:shuza": [27.8, 5.8, 57.4, 142.7],
  "person:hanabi": [20.6, 0, 64.8, 133.3],
  "person:chigiri": [30.8, 0, 37.4, 133.3],
  "person:mamoru": [5.5, 0, 87, 129.4],
  "person:james": [28.5, 0, 68, 161.8],
  "person:luna": [11.5, 0, 72.9, 175.1],
  "person:terra": [24.2, 0, 57.5, 132.5],
  "person:yoake": [22.1, 0, 60.8, 132.6],
};

/** Pictures too wide for the upright plate stand whole: width over height. */
export const WIDE: Record<string, number> = {
  "dossier:zeus": 1.289,
  "dream-person:kaisaku": 1.013,
  "dream-dolminence:lupin": 1,
  "dream-chapter:1": 1.013,
  "dream-chapter:5": 1,
  "dream-chapter:6": 1.013,
  "form:saga:hybrid": 0.907,
  "form:saga:full-custom": 0.911,
  "chapter:02": 1.333,
  "chapter:05": 1.5,
  "chapter:06": 1.777,
  "chapter:07": 1.5,
};

/** Forms the index pages only have a 240px chip of: the Form Archive's own
 * file of the same picture, 960px wide. */
export const ARCHIVE_FILES: Record<string, string> = {
  "form:saga:illusionculum": "/archive-media/saga-439c915799033613.webp",
  "form:saga:illusionculum-ultra": "/archive-media/saga-5dbe4ad6e5e58335.webp",
  "form:saga:meta-unitas": "/archive-media/saga-f621ab4db52d8b43.webp",
  "form:saga:meta-unitas-ultra": "/archive-media/saga-7f1ec4522aa9f6b1.webp",
  "form:saga:far-from": "/archive-media/saga-450f52a82946f86c.webp",
};
