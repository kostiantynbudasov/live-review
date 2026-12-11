/**
 * True for an image URL that names a file of the site itself (SPEC §7.7): a root-relative path
 * such as `/picture.jpg`. A protocol-relative URL (`//host/picture.jpg`) names another host.
 */
export const isSiteFile = (url: string): boolean => url.startsWith('/') && !url.startsWith('//');
