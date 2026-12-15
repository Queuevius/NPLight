// Runs in the visitor's browser, in Your Look in Settings (LNP35): a style sheet dropped on the
// Custom box, or picked with its button, is sent straight away.
(() => {
  const box = document.querySelector<HTMLFormElement>("form.look-drop");
  const input = box?.querySelector<HTMLInputElement>("input.look-file");
  if (box === null || box === undefined || input === null || input === undefined) return;
  input.addEventListener("change", () => {
    if ((input.files?.length ?? 0) > 0) box.submit();
  });
  for (const kind of ["dragenter", "dragover"])
    box.addEventListener(kind, (e) => {
      e.preventDefault();
      box.classList.add("look-dropping");
    });
  box.addEventListener("dragleave", () => box.classList.remove("look-dropping"));
  box.addEventListener("drop", (e) => {
    e.preventDefault();
    box.classList.remove("look-dropping");
    const files = e.dataTransfer?.files;
    if (files === undefined || files.length === 0) return;
    const one = new DataTransfer();
    const first = files[0];
    if (first !== undefined) one.items.add(first);
    input.files = one.files;
    box.submit();
  });
})();
