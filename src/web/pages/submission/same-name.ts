const nameKey = (name: string): string => name.toLowerCase().replaceAll('&', ' and ').replace(/[^\p{L}\p{N}]+/gu, '');

/** Case, punctuation and "&" for "and" do not make another name. Another legal form does. */
export const isSameName = (a: string, b: string): boolean => nameKey(a) === nameKey(b);
