const methods = document.querySelector('.build-methods');
const tabs = [...methods.querySelectorAll('a')];
methods.setAttribute('role', 'tablist');
for (const tab of tabs) {
  const panel = document.querySelector(tab.hash);
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', panel.id);
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', tab.id);
  panel.tabIndex = 0;
}

function showMethod(activeTab) {
  for (const tab of tabs) {
    const active = tab === activeTab;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    document.querySelector(tab.hash).hidden = !active;
  }
}

function chooseMethod(tab) {
  showMethod(tab);
  if (location.hash !== tab.hash) history.replaceState(null, '', tab.hash);
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    chooseMethod(tab);
  });
  tab.addEventListener('keydown', event => {
    const keys = {ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    const next = tabs[keys[event.key]];
    chooseMethod(next);
    next.focus();
  });
}
const methodForHash = () => tabs.find(tab => tab.hash === location.hash);
showMethod(methodForHash() || tabs[0]);
window.addEventListener('hashchange', () => {
  const tab = methodForHash();
  if (tab) showMethod(tab);
});

for (const snippet of document.querySelectorAll('.snippet')) {
  const button = snippet.querySelector('.copy');
  const label = button.querySelector('span');
  const code = snippet.querySelector('code');
  const status = snippet.querySelector('[role="status"]');
  let reset;
  button.hidden = false;
  button.addEventListener('click', async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
    } catch {
      // When clipboard access is unavailable, leave the exact snippet selected for native Copy.
      code.closest('pre').focus({preventScroll: true});
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.dataset.state = 'manual';
      label.textContent = 'Selected';
      status.textContent = 'Text selected. Use your device’s Copy command.';
      return;
    }
    button.dataset.state = 'copied';
    label.textContent = 'Copied';
    status.textContent = 'Copied to clipboard.';
    reset = setTimeout(() => {
      delete button.dataset.state;
      label.textContent = 'Copy';
      status.textContent = '';
    }, 2400);
  });
}
