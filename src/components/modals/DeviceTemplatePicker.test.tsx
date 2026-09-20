import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { DEVICE_TEMPLATES_BY_KEY } from '../../utils/deviceTemplates';
import { initialSelection, renameRow } from '../../utils/templateSelection';
import DeviceTemplatePicker from './DeviceTemplatePicker';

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
});
