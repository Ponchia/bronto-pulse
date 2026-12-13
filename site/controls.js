for (const group of document.querySelectorAll('.switch')) {
  const buttons = [...group.querySelectorAll('button')];
  function select(chosen) {
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button === chosen));
      document.getElementById(button.getAttribute('aria-controls')).hidden = button !== chosen;
    }
  }
  for (const button of buttons) button.addEventListener('click', () => select(button));
  select(buttons[0]);
  group.hidden = false;
}
for (const button of document.querySelectorAll('.copy')) {
  if (!navigator.clipboard) continue;
  button.hidden = false;
  let timer;
  button.addEventListener('click', async () => {
    const code = button.parentElement.querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = 'Selected';
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = 'Copy';
    }, 2500);
  });
}
