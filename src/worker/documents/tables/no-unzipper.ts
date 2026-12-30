/**
 * Takes the place of the package `unzipper` in the Worker. exceljs loads it for
 * its streaming reader, which the app does not use, and it brings a storage
 * client along that does not belong here. See `vite.config.ts`.
 */
export default {};
