// Ordinary World landmarks shared by browser history and the reading guide.
// Other fragments have their own arrival rules.
export function isWorldReadingSection(hash: string) {
  const id = hash.replace(/^#/, "");
  return (
    /^(?:top|story|riders|records|manager-archive(?:-(?:dogs|other|unmanaged))?|world-column-\d+)$/.test(id) ||
    /^(?:cast-roster|world-brief|episode-notes|glossary|quotes|wa-.+)$/.test(id)
  );
}
