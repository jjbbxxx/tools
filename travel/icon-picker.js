// “编辑地点”里的图标选择。默认自动识别，展开后可手动指定。
function createIconPicker(root) {
  const { ICONS, LABELS, iconKey } = PlaceIcons;
  const current = root.querySelector('.icon-current');
  const grid = root.querySelector('.icon-grid');
  let place = null;
  let choice = '';

  const option = (key, icon, label) => `<button type="button" data-icon="${key}" aria-pressed="${key === choice}">
    ${ICONS[icon]}<span>${label}</span></button>`;

  function render() {
    const auto = iconKey({ ...place, iconChoice: '' });
    current.innerHTML = `${ICONS[choice || auto]}<span>${choice ? LABELS[choice] : `自动（${LABELS[auto]}）`}</span>`;
    grid.innerHTML = option('', auto, '自动') + Object.keys(ICONS).map(key => option(key, key, LABELS[key])).join('');
  }

  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-icon]');
    if (!button) return;
    choice = button.dataset.icon;
    render();
    grid.querySelector(`[data-icon="${choice}"]`).focus({ preventScroll: true });
  });

  return {
    open(next) {
      place = next;
      choice = ICONS[next.iconChoice] ? next.iconChoice : '';
      root.open = false;
      render();
    },
    value: () => choice
  };
}
