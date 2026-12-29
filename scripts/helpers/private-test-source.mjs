export function privateTestSource(name) {
  const path = process.env[name];
  return {
    path,
    skip: path ? false : `Set ${name} to the local owner-supplied export`,
  };
}
