/**
 * Copy a text that is still on its way. Safari only allows it during the click, so the clipboard gets the
 * promise; browsers that do not take promises get the text when it arrives.
 * @param {Promise<string>} text
 * @param {{ clipboard?: Clipboard, Item?: typeof ClipboardItem }} [browser]
 * @returns {Promise<boolean>} false when it is not in the clipboard, for whatever reason
 */
export async function copyText(text, { clipboard = navigator.clipboard, Item = globalThis.ClipboardItem } = {}) {
  try {
    const blob = text.then(value => new Blob([value], { type: 'text/plain' }));
    blob.catch(() => {}); // the caller hears about it from `text`
    await clipboard.write([new Item({ 'text/plain': blob })]);
    return true;
  } catch {
    try {
      await clipboard.writeText(await text);
      return true;
    } catch {
      return false;
    }
  }
}
