function artworkRevision(path, digestFor) {
  return digestFor(path).slice(0, 32);
}

function isConfirmedArtwork([path, revision], digestFor) {
  return artworkRevision(path, digestFor) === revision;
}

export function mergeConfirmedReprints(targets, primarySources, confirmedReprints, digestFor) {
  const pinned = new Set();
  for (const [originalEncoding, ...copies] of confirmedReprints) {
    const [original] = originalEncoding;
    const canonical = targets.get(original);
    if (!canonical || !isConfirmedArtwork(originalEncoding, digestFor)) continue;
    if (!pinned.has(canonical)) {
      primarySources.set(canonical, original);
      pinned.add(canonical);
    }
    for (const encoding of copies) {
      const [copy] = encoding;
      const duplicate = targets.get(copy);
      if (
        !duplicate?.startsWith("image:asset-") ||
        duplicate === canonical ||
        !isConfirmedArtwork(encoding, digestFor)
      )
        continue;
      for (const [path, target] of targets) {
        if (target === duplicate) targets.set(path, canonical);
      }
    }
  }
}

export function revisionArtworkTargets(targets, primarySources, digestFor) {
  const revisions = new Map();
  for (const [path, target] of targets) {
    if (!target.startsWith("image:asset-")) continue;
    let revised = revisions.get(target);
    if (!revised) {
      const primary = primarySources.get(target);
      if (!primary) throw new Error(`Missing artwork revision source for ${target}`);
      revised = `${target}-${artworkRevision(primary, digestFor)}`;
      revisions.set(target, revised);
    }
    targets.set(path, revised);
  }
}
