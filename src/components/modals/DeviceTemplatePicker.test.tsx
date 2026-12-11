import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import { initialSelection, renameRow } from '../../utils/templateSelection';
import DeviceTemplatePicker from './DeviceTemplatePicker';

const warning = DEVICE_TEMPLATES_BY_KEY.get('warning')!;

const dimmer = DEVICE_TEMPLATES_BY_KEY.get('dimmer')!;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPicker(overrides: Partial<React.ComponentProps<typeof DeviceTemplatePicker>> = {}) {
  const onTemplateChange = vi.fn();
  const onRowsChange = vi.fn();
  const result = render(
    <DeviceTemplatePicker
      templateKey="dimmer"
      rows={initialSelection(dimmer, 'alias.0.Lamp', new Set())}
      parentId="alias.0.Lamp"
      existingIds={new Set<string>()}
      language="en"
      onTemplateChange={onTemplateChange}
      onRowsChange={onRowsChange}
      {...overrides}
    />
  );
  return { ...result, onTemplateChange, onRowsChange };
}

describe('DeviceTemplatePicker', () => {
  it('shows the selected template label and the checked count', () => {
    renderPicker();
    expect(screen.getByRole('button', { name: /Dimmer/ })).toBeTruthy();
    expect(screen.getByText('1 of 9')).toBeTruthy();
  });

  it('lists every template state, indicators included', () => {
    renderPicker();
    // Each row's name lives in its editable input, not in text content.
    expect(screen.getByDisplayValue('SET')).toBeTruthy();
    expect(screen.getByDisplayValue('ON_ACTUAL')).toBeTruthy();
    expect(screen.getByDisplayValue('UNREACH')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(dimmer.states.length);
  });

  it('names the template state only once a row has been renamed away from it', () => {
    const { rerender } = renderPicker();
    expect(screen.queryByText('← SET')).toBeNull();

    rerender(
      <DeviceTemplatePicker
        templateKey="dimmer"
        rows={renameRow(initialSelection(dimmer, 'alias.0.Lamp', new Set()), 'SET', 'Level', 'alias.0.Lamp', new Set())}
        parentId="alias.0.Lamp"
        existingIds={new Set<string>()}
        language="en"
        onTemplateChange={vi.fn()}
        onRowsChange={vi.fn()}
      />
    );
    expect(screen.getByText('← SET')).toBeTruthy();
  });

  it('opens the dropdown and filters templates by label', () => {
    renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.change(screen.getByPlaceholderText('Filter…'), { target: { value: 'thermo' } });
    const list = screen.getByRole('listbox');
    expect(within(list).getByText('Thermostat')).toBeTruthy();
    expect(within(list).queryByText('Socket')).toBeNull();
  });

  it('reports a template change by key', () => {
    const { onTemplateChange } = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.click(within(screen.getByRole('listbox')).getByText('Socket'));
    expect(onTemplateChange).toHaveBeenCalledWith('socket');
  });

  it('reports a row toggle', () => {
    const { onRowsChange } = renderPicker();
    fireEvent.click(screen.getByRole('checkbox', { name: 'ACTUAL' }));
    const rows = onRowsChange.mock.calls[0][0];
    expect(rows.find((r: { source: { name: string } }) => r.source.name === 'ACTUAL').checked).toBe(true);
  });

  it('checks and unchecks everything', () => {
    const { onRowsChange } = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(onRowsChange.mock.calls[0][0].every((r: { checked: boolean }) => r.checked)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'None' }));
    expect(onRowsChange.mock.calls[1][0].some((r: { checked: boolean }) => r.checked)).toBe(false);
  });

  it('reports an inline rename', () => {
    const { onRowsChange } = renderPicker();
    fireEvent.change(screen.getByDisplayValue('SET'), { target: { value: 'Level' } });
    const rows = onRowsChange.mock.calls[0][0];
    expect(rows.find((r: { source: { name: string } }) => r.source.name === 'SET').name).toBe('Level');
  });

  it('marks a colliding row and disables its checkbox', () => {
    renderPicker({
      rows: initialSelection(dimmer, 'alias.0.Lamp', new Set(['alias.0.Lamp.SET'])),
      existingIds: new Set(['alias.0.Lamp.SET']),
    });
    const box = screen.getByRole('checkbox', { name: 'SET' }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText('exists')).toBeTruthy();
  });

  it('shows the German labels', () => {
    renderPicker({ language: 'de' });
    expect(screen.getByText('1 von 9')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alle' })).toBeTruthy();
  });

  it('closes the dropdown when clicking outside it', () => {
    renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    expect(screen.getByRole('listbox')).toBeTruthy();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes the dropdown on Escape without letting it reach a parent handler', () => {
    const parentKeyDown = vi.fn();
    render(
      <div onKeyDown={parentKeyDown}>
        <DeviceTemplatePicker
          templateKey="dimmer"
          rows={initialSelection(dimmer, 'alias.0.Lamp', new Set())}
          parentId="alias.0.Lamp"
          existingIds={new Set<string>()}
          language="en"
          onTemplateChange={vi.fn()}
          onRowsChange={vi.fn()}
        />
      </div>
    );
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.keyDown(screen.getByPlaceholderText('Filter…'), { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(parentKeyDown).not.toHaveBeenCalled();
  });

  it('selects a template via ArrowDown + Enter', () => {
    const { onTemplateChange } = renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    const input = screen.getByPlaceholderText('Filter…');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onTemplateChange).toHaveBeenCalledWith('airCondition'); // first entry, catalog order
  });

  it('renders an empty list without crashing when the filter matches nothing', () => {
    renderPicker();
    fireEvent.click(screen.getByRole('button', { name: /Dimmer/ }));
    fireEvent.change(screen.getByPlaceholderText('Filter…'), { target: { value: 'zzz-no-match' } });

    const list = screen.getByRole('listbox');
    expect(within(list).queryAllByRole('option')).toHaveLength(0);
  });

  it('renders no indicator separator for a template with no indicator states', () => {
    renderPicker({
      templateKey: 'warning',
      rows: initialSelection(warning, 'alias.0.Lamp', new Set()),
    });
    expect(screen.queryByText('Indicators')).toBeNull();
  });

  it('renders the invalid error marker', () => {
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', new Set()), 'SET', 'a b', 'alias.0.Lamp', new Set());
    renderPicker({ rows });
    expect(screen.getByText('invalid')).toBeTruthy();
  });

  it('renders the duplicate error marker', () => {
    // Renaming SET onto ACTUAL's name marks both rows duplicate, so there are two.
    const rows = renameRow(initialSelection(dimmer, 'alias.0.Lamp', new Set()), 'SET', 'ACTUAL', 'alias.0.Lamp', new Set());
    renderPicker({ rows });
    expect(screen.getAllByText('duplicate')).toHaveLength(2);
  });
});
