export function insertUploadedImage(editor, attrs, pos) {
  // Preserve any text selected while the image was uploading.
  const target = pos ?? editor.state.selection.head;

  return editor
    .chain()
    .focus()
    .setTextSelection(target)
    .setImage(attrs)
    .run();
}