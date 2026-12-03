(function () {
  'use strict';

  const model = window.HandoutThinkingMap;

  function open({ map, editing, geometryOptions, width, apply }) {
    const dialog = document.createElement('dialog');
    dialog.className = 'app-dialog snippet-dialog thinking-map-dialog';
    dialog.setAttribute('aria-labelledby', 'thinking-map-editor-title');
    dialog.innerHTML = `<form>
      <header><h2 id="thinking-map-editor-title"></h2><button type="button" class="app-dialog-close" aria-label="Close">×</button></header>
      <div class="thinking-map-editor-body">
        <div class="form-grid thinking-map-fields"></div>
        <div class="thinking-map-example" role="region" aria-label="Map preview"></div>
      </div>
      <p class="thinking-map-fit-message" role="status"></p>
      <footer><button type="button" class="button secondary" data-cancel>Cancel</button><button type="submit" class="button primary"></button></footer>
    </form>`;
    const form = dialog.querySelector('form');
    const fields = form.querySelector('.thinking-map-fields');
    const stageFields = document.createElement('div');
    stageFields.className = 'thinking-map-stages';
    const example = form.querySelector('.thinking-map-example');
    const fitMessage = form.querySelector('.thinking-map-fit-message');
    const caption = model.names[map.kind];
    form.querySelector('h2').textContent = (editing ? 'Edit ' : 'Insert ') + caption;
    form.querySelector('[type="submit"]').textContent = editing ? 'Apply' : 'Insert ' + caption;

    function updatePreview() {
      const geometry = model.layout(map, width, geometryOptions);
      example.innerHTML = model.markup(geometry, map.kind, { links: false });
      let message = '';
      if (geometry.dimensionWarning) message = geometry.dimensionWarning;
      else if (geometry.crowded) message = 'Some labels extend below the circle. Make more room or shorten them to fit.';
      else if (geometry.tooNarrow) message = model.widthWarnings[map.kind];
      else if (geometry.h > geometryOptions.maxHeight) {
        message = {
          flow: 'This map needs more vertical space. Use shorter boxes or fewer rows.',
          circle: 'This map needs more vertical space. Reduce the dimensions or give it more room.',
          tree: 'This map needs more vertical space. Use shorter labels or fewer categories.'
        }[map.kind];
      }
      fitMessage.textContent = message;
    }

    function field(name, value, update, { multiline = false, placeholder = '' } = {}) {
      const label = document.createElement('label');
      const input = document.createElement(multiline ? 'textarea' : 'input');
      input.value = value;
      input.placeholder = placeholder;
      if (multiline) input.rows = 4;
      label.append(name, input);
      input.oninput = () => { update(input.value); updatePreview(); };
      return label;
    }

    function button(parent, text, action, { label = text, disabled = false } = {}) {
      const control = document.createElement('button');
      control.type = 'button';
      control.className = 'button secondary';
      control.textContent = text;
      control.setAttribute('aria-label', label);
      if (label !== text) control.title = label;
      control.disabled = disabled;
      control.onclick = action;
      parent.append(control);
      return control;
    }

    function optionField(key, name, onChange) {
      const count = key === 'stages-per-row';
      const label = field(name, map.options[key] ?? '', raw => {
        const value = raw.trim(), error = value ? model.optionError(key, value) : '';
        input.setCustomValidity(error);
        if (error) return;
        if (value) map.options[key] = value;
        else delete map.options[key];
        onChange?.();
      }, { placeholder: count ? 'Auto' : 'Auto (e.g. 2in)' });
      const input = label.querySelector('input');
      if (count) {
        input.type = 'number';
        input.min = '1';
        input.step = '1';
      }
      return label;
    }

    function circleFields() {
      const topic = field('Topic', map.topic, value => { map.topic = value; }, { placeholder: 'Leave blank for students' });
      const ideas = field('Ideas (one per line)', map.ideas.join('\n'), value => {
        map.ideas = value.split('\n').map(idea => idea.trim()).filter(Boolean);
      }, { multiline: true, placeholder: 'Leave blank for brainstorming' });
      const toggle = document.createElement('label');
      toggle.className = 'checkbox-field';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = map.frame !== null;
      toggle.append(checkbox, 'Add Frame of Reference');
      const frame = field('Frame text', map.frame || '', value => { map.frame = value; }, { placeholder: 'Sources or perspectives' });
      const diameters = document.createElement('div'), frameSizes = document.createElement('div');
      diameters.className = frameSizes.className = 'thinking-map-layout-fields';
      const inner = optionField('inner-diameter', 'Inner diameter', validateDiameters);
      const outer = optionField('outer-diameter', 'Outer diameter', validateDiameters);
      diameters.append(inner, outer);
      frameSizes.append(optionField('frame-width', 'Frame width'), optionField('frame-height', 'Frame height'));
      function validateDiameters() {
        const input = inner.querySelector('input'), value = input.value.trim();
        input.setCustomValidity((value && model.optionError('inner-diameter', value)) || model.circleSizeError(map.options));
      }
      function updateFrameFields() {
        frame.hidden = frameSizes.hidden = !checkbox.checked;
        for (const input of frameSizes.querySelectorAll('input')) input.disabled = !checkbox.checked;
        map.frame = checkbox.checked ? frame.querySelector('input').value : null;
        updatePreview();
      }
      checkbox.onchange = updateFrameFields;
      validateDiameters();
      updateFrameFields();
      fields.append(topic, ideas, diameters, toggle, frame, frameSizes);
    }

    function flowSettings() {
      const group = document.createElement('fieldset'), legend = document.createElement('legend');
      legend.textContent = 'Layout';
      const controls = document.createElement('div');
      controls.className = 'thinking-map-layout-fields thinking-map-flow-options';
      for (const [key, name] of [
        ['stages-per-row', 'Stages per row'], ['stage-height', 'Stage box height'], ['substep-height', 'Substep box height']
      ]) {
        controls.append(optionField(key, name));
      }
      group.append(legend, controls);
      fields.append(group, stageFields);
    }

    function flowFields(stageFocus, detailFocus) {
      stageFields.replaceChildren();
      delete map.stages[0].breakBefore;
      let focus;
      for (const [index, stage] of map.stages.entries()) {
        const group = document.createElement('fieldset');
        const legend = document.createElement('legend');
        const title = 'Stage ' + (index + 1);
        legend.textContent = title;
        group.append(legend);
        const stageField = field(title, stage.text, value => { stage.text = value; }, { placeholder: 'Leave blank for students' });
        stageField.firstChild.remove();
        stageField.querySelector('input').setAttribute('aria-label', title);
        group.append(stageField);
        if (stageFocus === index) focus = stageField.querySelector('input');
        if (index > 0) {
          const label = document.createElement('label'), checkbox = document.createElement('input');
          label.className = 'checkbox-field thinking-map-row-break';
          checkbox.type = 'checkbox';
          checkbox.checked = !!stage.breakBefore;
          checkbox.setAttribute('aria-label', `Start stage ${index + 1} on a new row`);
          checkbox.onchange = () => {
            if (checkbox.checked) stage.breakBefore = true;
            else delete stage.breakBefore;
            updatePreview();
          };
          label.append(checkbox, 'Start on a new row');
          group.append(label);
        }
        for (const [detailIndex, detail] of stage.details.entries()) {
          const row = document.createElement('div');
          row.className = 'thinking-map-detail';
          const detailName = 'Substep ' + (detailIndex + 1);
          const label = field(detailName, detail, value => { stage.details[detailIndex] = value; });
          label.querySelector('input').setAttribute('aria-label', title + ' ' + detailName.toLowerCase());
          if (stageFocus === index && detailFocus === detailIndex) focus = label.querySelector('input');
          row.append(label);
          button(row, '×', () => {
            stage.details.splice(detailIndex, 1);
            flowFields(index, Math.min(detailIndex, stage.details.length - 1));
          }, { label: 'Remove ' + title.toLowerCase() + ' ' + detailName.toLowerCase() });
          group.append(row);
        }
        const controls = document.createElement('div');
        controls.className = 'thinking-map-stage-controls';
        button(controls, 'Add substep', () => {
          stage.details.push('');
          flowFields(index, stage.details.length - 1);
        }, { label: 'Add substep to ' + title.toLowerCase() });
        const move = next => {
          [map.stages[index], map.stages[next]] = [map.stages[next], stage];
          flowFields(next);
        };
        button(controls, '↑', () => move(index - 1), { label: 'Move ' + title.toLowerCase() + ' up', disabled: index === 0 });
        button(controls, '↓', () => move(index + 1), { label: 'Move ' + title.toLowerCase() + ' down', disabled: index === map.stages.length - 1 });
        button(controls, 'Remove', () => {
          map.stages.splice(index, 1);
          flowFields(Math.min(index, map.stages.length - 1));
        }, { label: 'Remove ' + title.toLowerCase(), disabled: map.stages.length === 1 });
        group.append(controls);
        stageFields.append(group);
      }
      button(stageFields, 'Add stage', () => {
        map.stages.push({ text: '', details: [] });
        flowFields(map.stages.length - 1);
      });
      updatePreview();
      focus?.focus();
    }

    function treeFields() {
      const categories = document.createElement('div');
      categories.className = 'thinking-map-stages';
      fields.append(field('Topic', map.topic, value => { map.topic = value; }, { placeholder: 'Leave blank for students' }), categories);
      function addEntry(siblings) {
        const entry = { text: '', children: [] };
        siblings.push(entry);
        draw(entry);
      }
      function draw(focusEntry) {
        categories.replaceChildren();
        let focus;
        function entryField(entry, title, accessibleName = title) {
          const label = field(title, entry.text, value => { entry.text = value; });
          const input = label.querySelector('input');
          input.setAttribute('aria-label', accessibleName);
          if (entry === focusEntry) focus = input;
          return label;
        }
        function entries(nodes, name, depth = 0) {
          const list = document.createElement('div');
          list.className = depth < 4 ? 'thinking-map-tree-entries thinking-map-tree-indented' : 'thinking-map-tree-entries';
          for (const [index, node] of nodes.entries()) {
            const row = document.createElement('div');
            row.className = 'thinking-map-detail thinking-map-tree-detail';
            const title = (node.children.length ? 'Subcategory ' : 'Detail ') + (index + 1);
            const location = name + ' ' + title.toLowerCase();
            row.append(entryField(node, title, location));
            button(row, '+', () => addEntry(node.children), { label: 'Add detail under ' + location.toLowerCase() });
            button(row, '×', () => {
              nodes.splice(index, 1);
              draw(nodes[Math.min(index, nodes.length - 1)]);
            }, { label: 'Remove ' + location.toLowerCase() });
            list.append(row);
            if (node.children.length) list.append(entries(node.children, location, depth + 1));
          }
          return list;
        }
        for (const [index, category] of map.categories.entries()) {
          const group = document.createElement('fieldset');
          const legend = document.createElement('legend');
          const title = 'Category ' + (index + 1);
          legend.textContent = title;
          const label = entryField(category, title);
          label.firstChild.remove();
          group.append(legend, label);
          if (category.children.length) group.append(entries(category.children, title));
          const controls = document.createElement('div');
          controls.className = 'thinking-map-stage-controls';
          button(controls, 'Add detail', () => addEntry(category.children), { label: 'Add detail to ' + title.toLowerCase() });
          const move = next => {
            [map.categories[index], map.categories[next]] = [map.categories[next], category];
            draw(category);
          };
          button(controls, '↑', () => move(index - 1), { label: 'Move ' + title.toLowerCase() + ' up', disabled: index === 0 });
          button(controls, '↓', () => move(index + 1), { label: 'Move ' + title.toLowerCase() + ' down', disabled: index === map.categories.length - 1 });
          button(controls, 'Remove', () => {
            map.categories.splice(index, 1);
            draw(map.categories[Math.min(index, map.categories.length - 1)]);
          }, { label: 'Remove ' + title.toLowerCase() });
          group.append(controls);
          categories.append(group);
        }
        const addCategory = button(categories, 'Add category', () => addEntry(map.categories));
        updatePreview();
        if (focusEntry) (focus || addCategory).focus();
      }
      draw();
    }

    if (map.kind === 'circle') circleFields();
    else if (map.kind === 'tree') treeFields();
    else {
      if (!map.stages.length) map.stages.push({ text: '', details: [] });
      flowSettings();
      flowFields();
    }
    updatePreview();
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    form.querySelector('.app-dialog-close').onclick = form.querySelector('[data-cancel]').onclick = () => dialog.close();
    form.onsubmit = event => {
      event.preventDefault();
      dialog.close();
      apply(model.serialize(map));
    };
    document.body.append(dialog);
    dialog.showModal();
    (map.kind === 'flow' ? stageFields : fields).querySelector('input')?.focus();
  }

  window.HandoutThinkingMapEditor = { open };
})();
