(function () {
  'use strict';
  const { find, applicable, label, groups } = window.HandoutInsert;
  const maps = groups.find(group => group.label === 'Thinking Maps');
  const sharedCategories = [
    ['Text', ['paragraph', 'heading', 'bulleted-list', 'checklist', 'link', 'internal-link']],
    ['Media', ['image', 'drawing', 'qr', 'youtube', 'video']],
    ['Layout', ['table', 'rubric', 'columns', 'cards', 'wrap', 'pagebreak', 'style']],
    [maps.label, maps.items.map(item => item.id)]
  ];
  const handoutCategory = ['Questions', ['question', 'multiple-choice', 'lines', 'inline-lines', 'space', 'box', 'dots', 'total-points', 'grade-box']];
  const slideCategory = ['Slide', ['background', 'text', 'notes', 'center', 'list', 'footer', 'fit']];
  const center = 218;

  function sector(button, angle, spread, inner, outer) {
    const point = (radius, degrees) => {
      const radians = degrees * Math.PI / 180;
      return [center + radius * Math.cos(radians), center + radius * Math.sin(radians)];
    };
    const edge = Array.from({ length: 25 }, (_, index) => angle - spread / 2 + spread * index / 24);
    const shape = [...edge.map(degrees => point(outer, degrees)), ...edge.reverse().map(degrees => point(inner, degrees))];
    const left = Math.min(...shape.map(([x]) => x)), right = Math.max(...shape.map(([x]) => x));
    const top = Math.min(...shape.map(([, y]) => y)), bottom = Math.max(...shape.map(([, y]) => y));
    const [x, y] = point((inner + outer) / 2, angle);
    Object.assign(button.style, {
      left: left + 'px', top: top + 'px', width: right - left + 'px', height: bottom - top + 'px',
      clipPath: 'polygon(' + shape.map(([px, py]) => (px - left) + 'px ' + (py - top) + 'px').join(',') + ')'
    });
    button.style.setProperty('--label-x', x - left + 'px');
    button.style.setProperty('--label-y', y - top + 'px');
  }

  function mount({ preview, prepare, insert }) {
    const menu = document.createElement('div');
    menu.className = 'insert-wheel';
    menu.popover = 'manual';
    menu.tabIndex = -1;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Insert element');
    const inner = document.createElement('div'), outer = document.createElement('div');
    inner.className = 'insert-wheel-inner';
    inner.setAttribute('role', 'group');
    inner.setAttribute('aria-label', 'Categories');
    outer.className = 'insert-wheel-outer';
    outer.id = 'insert-wheel-options';
    outer.setAttribute('role', 'group');
    outer.hidden = true;
    const hub = document.createElement('span');
    hub.className = 'insert-wheel-hub';
    hub.setAttribute('aria-hidden', 'true');
    hub.textContent = '+';
    menu.append(hub, inner, outer);
    document.body.append(menu);
    let opening, active, hoverTimer;

    function close(focus = false) {
      if (!opening) return;
      opening.abort();
      opening = null;
      clearTimeout(hoverTimer);
      menu.hidePopover();
      if (focus) preview.focus({ preventScroll: true });
    }
    function choice(caption) {
      const button = document.createElement('button');
      button.type = 'button';
      const title = document.createElement('span');
      title.textContent = caption;
      button.append(title);
      return button;
    }
    function open(event, keyboard = false, afterElement) {
      const target = event.target;
      close();
      const context = prepare(afterElement || target, !!afterElement);
      if (!context) return;
      const items = [...sharedCategories, context.mode === 'slides' ? slideCategory : handoutCategory];
      const categorySpread = 360 / items.length;
      const categoryAngle = index => -90 + index * categorySpread;
      const categoriesButtons = [];
      active = -1;
      outer.hidden = true;
      outer.replaceChildren();
      function expand(index) {
        clearTimeout(hoverTimer);
        if (active === index) return;
        active = index;
        const [name, ids] = items[index];
        categoriesButtons.forEach((button, i) => button.setAttribute('aria-expanded', String(i === index)));
        const options = ids.map(find).filter(item => !item.format || item.format === context.mode);
        const spread = 360 / options.length;
        outer.setAttribute('aria-label', name + ' options');
        outer.replaceChildren(...options.map((item, ordinal) => {
          const button = choice(label(item, context.mode));
          button.disabled = !applicable(item, context);
          if (button.disabled && item.saved) button.title = 'Save the document before adding image files.';
          sector(button, categoryAngle(index) + ordinal * spread, spread - 2, 116, 214);
          button.onclick = () => { close(); insert(item.id, context); };
          return button;
        }));
        outer.hidden = false;
      }
      items.forEach(([name], index) => {
        const button = choice(name);
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', outer.id);
        sector(button, categoryAngle(index), categorySpread - 2, 36, 110);
        button.addEventListener('pointerenter', () => {
          // Let the pointer pass through a neighboring sector on its way out.
          if (active < 0) expand(index);
          else hoverTimer = setTimeout(() => expand(index), 125);
        });
        button.addEventListener('pointerleave', () => clearTimeout(hoverTimer));
        button.addEventListener('focus', () => expand(index));
        button.onclick = () => { expand(index); outer.querySelector('button:enabled')?.focus(); };
        categoriesButtons.push(button);
      });
      inner.replaceChildren(...categoriesButtons);
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      const scale = Math.min(1, (width - 16) / (2 * center), (height - 16) / (2 * center));
      const radius = center * scale;
      const bounds = (event.type === 'keydown' && afterElement ? afterElement : target).getBoundingClientRect();
      const x = keyboard ? (bounds.left + bounds.right) / 2 : event.clientX;
      const y = keyboard ? (bounds.top + bounds.bottom) / 2 : event.clientY;
      Object.assign(menu.style, {
        left: Math.max(8, Math.min(x - radius, width - 2 * radius - 8)) + 'px',
        top: Math.max(8, Math.min(y - radius, height - 2 * radius - 8)) + 'px',
        transform: `scale(${scale})`
      });
      menu.showPopover();
      (keyboard ? categoriesButtons[0] : menu).focus({ preventScroll: true });

      opening = new AbortController();
      const { signal } = opening;
      document.addEventListener('pointerdown', next => {
        if (!menu.contains(next.target)) close();
      }, { capture: true, signal });
      window.addEventListener('resize', () => close(true), { signal });
      document.addEventListener('keydown', key => {
        if (key.key === 'Escape') {
          key.preventDefault();
          key.stopImmediatePropagation();
          close(true);
          return;
        }
        if (!menu.contains(key.target)) return;
        const buttons = [...outer.querySelectorAll('button:enabled')];
        const options = buttons.includes(key.target);
        const focusable = key.key === 'Tab' ? [...categoriesButtons, ...buttons] : options ? buttons : categoriesButtons;
        const index = focusable.indexOf(key.target);
        let next;
        if (key.key === 'ArrowDown' && !options) {
          if (active < 0) expand(0);
          next = outer.querySelector('button:enabled');
        } else if (key.key === 'ArrowUp' && options) next = categoriesButtons[active];
        else if (key.key === 'ArrowLeft' || key.key === 'ArrowRight' || key.key === 'Tab') {
          const direction = key.key === 'ArrowLeft' || key.shiftKey ? -1 : 1;
          next = focusable[index < 0 ? (direction < 0 ? focusable.length - 1 : 0) : (index + direction + focusable.length) % focusable.length];
        }
        if (next) {
          key.preventDefault();
          next.focus();
        }
      }, { capture: true, signal });
    }
    const consume = event => { event.preventDefault(); event.stopImmediatePropagation(); };
    menu.addEventListener('contextmenu', consume);
    const isPreview = event => preview.contains(event.target);
    const ctrlClick = event => event.button === 0 && event.ctrlKey && !event.metaKey;
    document.addEventListener('mousedown', event => {
      if (isPreview(event) && (event.button === 2 || ctrlClick(event))) consume(event);
    }, true);
    document.addEventListener('click', event => {
      if (isPreview(event) && ctrlClick(event)) { consume(event); open(event); }
    }, true);
    preview.addEventListener('contextmenu', event => { consume(event); open(event); }, true);
    preview.addEventListener('keydown', event => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      consume(event);
      open(event, true);
    }, true);
    return { close, openAfter: (event, element) => open(event, event.detail === 0, element) };
  }

  window.HandoutInsertWheel = { mount };
})();
